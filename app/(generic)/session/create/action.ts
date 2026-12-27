"use server";

import { compGameLogTable } from "@/db/schema/compGameLog";
import { gameTable } from "@/db/schema/game";
import { gameCategoryTable } from "@/db/schema/gameCategory";
import { gameFamilyTable } from "@/db/schema/gameFamily";
import { gameMechanicTable } from "@/db/schema/gameMechanic";
import { juncGameCategoryTable } from "@/db/schema/juncGameCategory";
import { juncGameFamilyTable } from "@/db/schema/juncGameFamily";
import { juncGameMechanicTable } from "@/db/schema/juncGameMechanic";
import { groupTable } from "@/db/schema/group";
import { notificationsTable } from "@/db/schema/notifications";
import { profileTable } from "@/db/schema/profile";
import { profileGroupTable } from "@/db/schema/profileGroup";
import { db } from "@/utils/db";
import { requireTribeAdmin } from "@/utils/auth";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { updateTag } from "next/cache";
import {
  BGGDetailsInterface,
  BGGLinkInterface,
  fetchBGGDetails,
} from "@/utils/fetchBgg";
import { rollingPlayerStatsTable } from "@/db/schema/rollingPlayerStats";
import { gameExpansionTable } from "@/db/schema/gameExpansion";
import { juncSessionExpansionTable } from "@/db/schema/juncSessionExpansion";
import { customAlphabet } from "nanoid";
import {
  invalidateEloCaches,
  lockGamesForElo,
  replayGameElo,
} from "@/utils/eloReplay";
import { type PositionedRow, validateAndDeriveRows } from "@/utils/sessionLog";

type Notification = typeof notificationsTable.$inferInsert;
// A session write always sets the PositionedRow columns, though some are
// nullable in the database
type CompGameLog = typeof compGameLogTable.$inferInsert & PositionedRow;

// Game log entry as submitted by the client. Anonymous players have no
// profile yet: profileId is null and anonymousPlayer carries their name.
// expansionIds is session-level (same list on every row) and is peeled off
// before the row is written to comp_game_log. isTie is derived here.
export type SessionLogInput = Omit<CompGameLog, "profileId" | "isTie"> & {
  profileId: number | null;
  anonymousPlayer?: { firstName: string; lastName: string };
  expansionIds?: number[];
};

const generateAnonId = customAlphabet(
  "0123456789abcdefghijklmnopqrstuvwxyz",
  10,
);

const getDefaultAvatar = () =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/profile/default_${Math.floor(Math.random() * 8) + 1}.png`;

export async function notifyPlayersOfSession(notification: Notification[]) {
  try {
    const result = await db
      .insert(notificationsTable)
      .values(notification)
      .returning();

    if (result.length === 0) {
      console.error(
        "Failed to insert new session entries into notifications table",
      );
    }
  } catch (error) {
    console.error(
      "Issue when trying to insert into notifications table:",
      error,
    );
  }
}

export async function getTribes(profileId: number) {
  try {
    const sq = db
      .select({
        id: groupTable.id,
        name: groupTable.name,
        image: groupTable.image,
      })
      .from(groupTable)
      .as("sq");

    const result = await db
      .select({
        id: profileGroupTable.groupId,
        name: sq.name,
        image: sq.image,
      })
      .from(profileGroupTable)
      .leftJoin(sq, eq(profileGroupTable.groupId, sq.id))
      .where(
        and(
          eq(profileGroupTable.profileId, profileId),
          inArray(profileGroupTable.roleId, [1, 2]),
        ),
      )
      .orderBy(sq.name);

    if (result.length === 0) {
      console.error("Did not retrieve any tribes from profileGroup table");
    }

    return result;
  } catch (error) {
    console.error("Issue when trying to retrieve tribes:", error);
    return [];
  }
}

export async function getRecentUsedTribes(profileId: number) {
  try {
    const latestPerTribe = db
      .selectDistinctOn([compGameLogTable.groupId], {
        groupId: compGameLogTable.groupId,
        latestAt: compGameLogTable.createdAt,
      })
      .from(compGameLogTable)
      .where(
        and(
          eq(compGameLogTable.profileId, profileId),
          eq(compGameLogTable.createdBy, profileId),
        ),
      )
      .orderBy(compGameLogTable.groupId, desc(compGameLogTable.createdAt))
      .as("latestPerTribe");

    const result = await db
      .select({
        id: groupTable.id,
        name: groupTable.name,
        image: groupTable.image,
        createdAt: latestPerTribe.latestAt,
      })
      .from(latestPerTribe)
      .innerJoin(groupTable, eq(latestPerTribe.groupId, groupTable.id))
      // Leaves out tribes where they can no longer record sessions
      .innerJoin(
        profileGroupTable,
        and(
          eq(profileGroupTable.groupId, latestPerTribe.groupId),
          eq(profileGroupTable.profileId, profileId),
          inArray(profileGroupTable.roleId, [1, 2]),
        ),
      )
      .orderBy(desc(latestPerTribe.latestAt))
      .limit(3);

    return result;
  } catch (error) {
    console.error("Issue when trying to retrieve recently used tribes:", error);
    return [];
  }
}

export async function getSelectablePlayers(tribeId: string) {
  try {
    const playerDetails = db.select().from(profileTable).as("playerDetails");

    const result = await db
      .select({
        profileId: profileGroupTable.profileId,
        groupId: profileGroupTable.groupId,
        firstName: playerDetails.firstName,
        lastName: playerDetails.lastName,
        username: playerDetails.username,
        profilePic: playerDetails.image,
        isAnonymous: playerDetails.isAnonymous,
      })
      .from(profileGroupTable)
      .innerJoin(
        playerDetails,
        eq(profileGroupTable.profileId, playerDetails.id),
      )
      .where(eq(profileGroupTable.groupId, tribeId));

    if (result.length === 0) {
      console.error("Did not retrieve any players from profileGroup table");
    }

    return result.map((p) => ({ ...p, isAnonymous: p.isAnonymous ?? false }));
  } catch (error) {
    console.error("Issue when trying to retrieve players:", error);
    return [];
  }
}

// Submit Session
export async function submitNewSession(submitted: SessionLogInput[]) {
  const payload = validateAndDeriveRows(submitted);
  if (!payload || payload.length === 0) {
    return { success: false };
  }

  const { sessionId } = payload[0];
  if (payload.some((log) => log.sessionId !== sessionId)) {
    return { success: false };
  }

  // All rows in a single session belong to the same tribe.
  // Only that tribe's Admins and SuperAdmins can record sessions.
  const affectedGroupIds = Array.from(
    new Set(payload.map((log) => log.groupId)),
  );
  try {
    for (const groupId of affectedGroupIds) {
      await requireTribeAdmin(groupId);
    }
  } catch {
    return { success: false };
  }

  try {
    // Anonymous profile creation and game log inserts must all succeed
    // together, or a retried submit could strand half-created players.
    const affected = await db.transaction(async (tx) => {
      await lockGamesForElo(tx, [payload[0].gameId]);

      // The id comes from the browser: without this, rows could be added to a
      // session that's already saved, including another tribe's. Checked after
      // the lock so that a double submit is caught too.
      const existing = await tx
        .select({ id: compGameLogTable.id })
        .from(compGameLogTable)
        .where(eq(compGameLogTable.sessionId, sessionId))
        .limit(1);
      if (existing.length > 0) {
        throw new Error("Session already exists");
      }

      const logs: CompGameLog[] = [];
      // Session-level, identical on every row - grab it once.
      const expansionIds = payload[0].expansionIds ?? [];

      for (const { anonymousPlayer, expansionIds: _expansionIds, ...log } of payload) {
        if (log.profileId !== null) {
          logs.push({ ...log, profileId: log.profileId });
          continue;
        }

        if (!anonymousPlayer?.firstName) {
          throw new Error("Anonymous player is missing a name");
        }

        // Create the anonymous profile. It keeps a null auth uuid until the
        // player signs up and claims it with the generated claim code.
        const [anonProfile] = await tx
          .insert(profileTable)
          .values({
            firstName: anonymousPlayer.firstName,
            lastName: anonymousPlayer.lastName,
            email: "",
            username: `anon_${generateAnonId()}`,
            description: "",
            gender: "Others",
            image: getDefaultAvatar(),
            isAnonymous: true,
            claimCode: generateAnonId(),
          })
          .returning({ id: profileTable.id });

        // Anonymous players join the tribe as regular members (role 3)
        await tx.insert(profileGroupTable).values({
          profileId: anonProfile.id,
          groupId: log.groupId,
          roleId: 3,
        });

        logs.push({ ...log, profileId: anonProfile.id });
      }

      const result = await tx.insert(compGameLogTable).values(logs).returning();
      if (result.length === 0) {
        throw new Error("Game log insert returned no rows");
      }

      // For rolling statistics. Rated (isVp) sessions feed the WPA-driving
      // columns; unrated sessions (coop/solo) only bump the "total games"
      // counters and never touch rollingScore.
      const rollingStats = logs.map((log) => ({
        profileId: log.profileId,
        groupId: log.groupId,
        rollingScore: log.isVp ? log.score! : 0,
        sessionsPlayed: log.isVp ? 1 : 0,
        sessionsWon: log.isVp && log.isWinner ? 1 : 0,
        unratedSessionsPlayed: log.isVp ? 0 : 1,
        unratedSessionsWon: !log.isVp && log.isWinner ? 1 : 0,
        latestSession: log.datePlayed,
      }));

      await tx
        .insert(rollingPlayerStatsTable)
        .values(rollingStats)
        .onConflictDoUpdate({
          target: [
            rollingPlayerStatsTable.profileId,
            rollingPlayerStatsTable.groupId,
          ],
          set: {
            rollingScore: sql`${rollingPlayerStatsTable.rollingScore} + EXCLUDED.rolling_score`,
            sessionsPlayed: sql`${rollingPlayerStatsTable.sessionsPlayed} + EXCLUDED.sessions_played`,
            sessionsWon: sql`${rollingPlayerStatsTable.sessionsWon} + EXCLUDED.sessions_won`,
            unratedSessionsPlayed: sql`${rollingPlayerStatsTable.unratedSessionsPlayed} + EXCLUDED.unrated_sessions_played`,
            unratedSessionsWon: sql`${rollingPlayerStatsTable.unratedSessionsWon} + EXCLUDED.unrated_sessions_won`,
            latestSession: sql`EXCLUDED.latest_session`,
          },
        });

      if (expansionIds.length > 0) {
        await tx
          .insert(juncSessionExpansionTable)
          .values(
            expansionIds.map((expansionId) => ({
              sessionId: logs[0].sessionId,
              expansionId,
            })),
          )
          .onConflictDoNothing();
      }

      // A backdated session changes every later Elo for this game
      const eloAffected = await replayGameElo(
        tx,
        logs[0].gameId,
        logs[0].datePlayed,
      );

      // Returns a list of profile_ids that need their cache invalidated
      return {
        profileIds: Array.from(new Set(logs.map((log) => log.profileId))),
        eloAffected,
      };
    });

    // Invalidate the cache of tribes and profiles
    for (const groupId of affectedGroupIds) {
      updateTag(`tribe:${groupId}`);
    }

    for (const profileId of affected.profileIds) {
      updateTag(`recent-games:${profileId}`);
    }
    invalidateEloCaches([affected.eloAffected]);

    return { success: true };
  } catch (error) {
    console.error("Failed to submit session: ", error);
    return { success: false };
  }
}

/**
 * Upserts game details and related metadata (categories, families, mechanics)
 * into the database. Uses onConflictDoNothing to handle duplicates efficiently.
 *
 * Strategy for minimizing DB calls:
 * 1. Single upsert for the game record
 * 2. Batch upsert for all categories, families, mechanics (3 calls)
 * 3. Batch upsert for all junction table entries (3 calls)
 * Total: 7 DB calls maximum (regardless of data size)
 */
export async function upsertGameDetails(selectedGame: BGGDetailsInterface) {
  try {
    const gameId = parseInt(selectedGame.id);

    // 1. Upsert the game record - returns rows only if a new game was inserted
    const inserted = await db
      .insert(gameTable)
      .values({
        id: gameId,
        name: selectedGame.title,
        imageUrl: selectedGame.image || null,
        thumbnail: selectedGame.thumbnail || null,
        yearPublished: parseInt(selectedGame.yearPublished) || 0,
        description: selectedGame.description,
        rating: parseFloat(selectedGame.rating) || 0,
        weight: parseFloat(selectedGame.weight) || 0,
        minPlayers: parseInt(selectedGame.minPlayers) || null,
        maxPlayers: parseInt(selectedGame.maxPlayers) || null,
        recPlayers: (parseInt(selectedGame.recPlayers) || null)?.toString(),
        playingTime: parseInt(selectedGame.playingTime) || null,
        minPlayingTime: parseInt(selectedGame.minPlayingTime) || null,
        maxPlayingTime: parseInt(selectedGame.maxPlayingTime) || null,
        minAge: parseInt(selectedGame.minAge) || null,
      })
      .onConflictDoNothing({ target: gameTable.id })
      .returning({ id: gameTable.id });

    const isNewGame = inserted.length > 0;

    // Only insert metadata and junction entries for new games
    if (isNewGame) {
      // 2. Batch upsert categories
      if (selectedGame.categories.length > 0) {
        const categoryValues = selectedGame.categories.map((cat) => ({
          id: parseInt(cat.id),
          category: cat.name,
        }));
        await db
          .insert(gameCategoryTable)
          .values(categoryValues)
          .onConflictDoNothing({ target: gameCategoryTable.id });
      }

      // 3. Batch upsert families
      if (selectedGame.families.length > 0) {
        const familyValues = selectedGame.families.map((fam) => ({
          id: parseInt(fam.id),
          family: fam.name,
        }));
        await db
          .insert(gameFamilyTable)
          .values(familyValues)
          .onConflictDoNothing({ target: gameFamilyTable.id });
      }

      // 4. Batch upsert mechanics
      if (selectedGame.mechanics.length > 0) {
        const mechanicValues = selectedGame.mechanics.map((mech) => ({
          id: parseInt(mech.id),
          mechanic: mech.name,
        }));
        await db
          .insert(gameMechanicTable)
          .values(mechanicValues)
          .onConflictDoNothing({ target: gameMechanicTable.id });
      }

      // 5. Batch insert junction table: game <-> categories
      if (selectedGame.categories.length > 0) {
        const juncCategoryValues = selectedGame.categories.map((cat) => ({
          gameId: gameId,
          categoryId: parseInt(cat.id),
        }));
        await db
          .insert(juncGameCategoryTable)
          .values(juncCategoryValues)
          .onConflictDoNothing();
      }

      // 6. Batch insert junction table: game <-> families
      if (selectedGame.families.length > 0) {
        const juncFamilyValues = selectedGame.families.map((fam) => ({
          gameId: gameId,
          familyId: parseInt(fam.id),
        }));
        await db
          .insert(juncGameFamilyTable)
          .values(juncFamilyValues)
          .onConflictDoNothing();
      }

      // 7. Batch insert junction table: game <-> mechanics
      if (selectedGame.mechanics.length > 0) {
        const juncMechanicValues = selectedGame.mechanics.map((mech) => ({
          gameId: gameId,
          mechanicId: parseInt(mech.id),
        }));
        await db
          .insert(juncGameMechanicTable)
          .values(juncMechanicValues)
          .onConflictDoNothing();
      }
    }

    return { success: true };
  } catch (error) {
    console.error("Failed to upsert game details:", error);
    return { success: false, error };
  }
}

// Fetches full expansion details (image, thumbnail, year) for a base game's
// expansion links. BGG's search/thing response only gives id+name for these,
// so a follow-up `thing` call is needed once the user opens the picker.
export async function getExpansionDetails(
  expansionLinks: BGGLinkInterface[],
): Promise<BGGDetailsInterface[]> {
  if (expansionLinks.length === 0) return [];
  return fetchBGGDetails(
    expansionLinks.map((link) => ({ type: "boardgameexpansion", id: link.id })),
  );
}

// Upserts the expansions selected for a session into game_expansion, keyed
// by BGG expansion id. Mirrors upsertGameDetails's onConflictDoNothing shape.
export async function upsertExpansionDetails(
  baseGameId: number,
  selectedExpansions: Pick<
    BGGDetailsInterface,
    "id" | "title" | "image" | "thumbnail" | "yearPublished" | "weight"
  >[],
) {
  if (selectedExpansions.length === 0) return { success: true };

  try {
    const expansionValues = selectedExpansions.map((expansion) => ({
      id: parseInt(expansion.id),
      name: expansion.title,
      imageUrl: expansion.image || null,
      thumbnail: expansion.thumbnail || null,
      yearPublished: parseInt(expansion.yearPublished) || null,
      weight: parseFloat(expansion.weight) || null,
      baseGameId,
    }));

    await db
      .insert(gameExpansionTable)
      .values(expansionValues)
      .onConflictDoNothing({ target: gameExpansionTable.id });

    return { success: true };
  } catch (error) {
    console.error("Failed to upsert expansion details:", error);
    return { success: false, error };
  }
}
