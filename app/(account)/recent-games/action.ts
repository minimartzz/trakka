"use server";
import { compGameLogTable } from "@/db/schema/compGameLog";
import { gameTable } from "@/db/schema/game";
import { groupTable } from "@/db/schema/group";
import { profileTable } from "@/db/schema/profile";
import { canViewProfileStats } from "@/utils/profileAccess";
import { db } from "@/utils/db";
import { cacheLife, cacheTag } from "next/cache";
import {
  and,
  countDistinct,
  desc,
  eq,
  gte,
  inArray,
  lte,
  max,
} from "drizzle-orm";
import { AvailableGame, AvailableTribe } from "@/utils/recordsProcessing";
import {
  FilteredCounts,
  SessionDataInterface,
  SessionExpansion,
} from "@/lib/interfaces";
import { expansionsForSessions } from "./data";

export interface RecentGamesFilters {
  result: "all" | "won" | "lost" | "tie";
  gameType: "all" | "competitive" | "cooperative";
  rating: "all" | "rated" | "unrated";
  gameIds: number[];
  tribeIds: string[];
  from?: string;
  to?: string;
}

export interface RecentGamesPage {
  sessions: SessionDataInterface[];
  totalSessions: number;
  counts: FilteredCounts; // All games the user has played
  availableGames: AvailableGame[];
  availableTribes: AvailableTribe[];
  expansions: Record<string, SessionExpansion[]>;
}

// SELECT that returns the full raw player rows for a set of sessions based on the
// found session IDs of the current user
function playerRowsForSessions(sessionIds: string[]) {
  // 1. Get user details
  const userDetails = db
    .select({
      id: profileTable.id,
      firstName: profileTable.firstName,
      lastName: profileTable.lastName,
      username: profileTable.username,
      profilePic: profileTable.image,
      isAnonymous: profileTable.isAnonymous,
    })
    .from(profileTable)
    .as("userDetails");

  // 2. Get tribe details
  const tribeDetails = db
    .select({
      id: groupTable.id,
      name: groupTable.name,
      image: groupTable.image,
    })
    .from(groupTable)
    .as("tribeDetails");

  // 3. Get the sessions based on the IDs and hydrate with user and tribe details
  return db
    .select({
      sessionId: compGameLogTable.sessionId,
      datePlayed: compGameLogTable.datePlayed,
      gameTitle: compGameLogTable.gameTitle,
      gameId: compGameLogTable.gameId,
      gameImage: gameTable.imageUrl,
      gameThumbnail: gameTable.thumbnail,
      gameWeight: gameTable.weight,
      playingTime: gameTable.playingTime,
      createdAt: compGameLogTable.createdAt,
      numPlayers: compGameLogTable.numPlayers,
      rowId: compGameLogTable.id,
      tribeId: tribeDetails.id,
      tribeName: tribeDetails.name,
      tribeImage: tribeDetails.image,
      profileId: userDetails.id,
      firstName: userDetails.firstName,
      lastName: userDetails.lastName,
      username: userDetails.username,
      profilePic: userDetails.profilePic,
      isAnonymous: userDetails.isAnonymous,
      isVp: compGameLogTable.isVp,
      coop: compGameLogTable.coop,
      teamId: compGameLogTable.teamId,
      victoryPoints: compGameLogTable.victoryPoints,
      position: compGameLogTable.position,
      isWinner: compGameLogTable.isWinner,
      isTie: compGameLogTable.isTie,
      isFirstPlay: compGameLogTable.isFirstPlay,
      isHighScore: compGameLogTable.highScore,
      rating: compGameLogTable.rating,
      eloBefore: compGameLogTable.eloBefore,
      eloAfter: compGameLogTable.eloAfter,
      eloSessionsBefore: compGameLogTable.eloSessionsBefore,
    })
    .from(compGameLogTable)
    .innerJoin(userDetails, eq(compGameLogTable.profileId, userDetails.id))
    .innerJoin(tribeDetails, eq(compGameLogTable.groupId, tribeDetails.id))
    .leftJoin(gameTable, eq(compGameLogTable.gameId, gameTable.id))
    .where(inArray(compGameLogTable.sessionId, sessionIds))
    .orderBy(desc(compGameLogTable.datePlayed));
}

// Counts + filter options over the user's entire history
// Cached on profileId: the result is identical for every page and filter combination,
// so keeping it out of the paged query stops it being recomputed on each change
async function queryProfileHistorySummary(profileId: number): Promise<{
  counts: FilteredCounts;
  availableGames: AvailableGame[];
  availableTribes: AvailableTribe[];
}> {
  "use cache";
  cacheLife("hours");
  cacheTag(`recent-games:${profileId}`);

  const historyRows = await db
    .select({
      sessionId: compGameLogTable.sessionId,
      gameId: compGameLogTable.gameId,
      gameTitle: compGameLogTable.gameTitle,
      gameImage: gameTable.imageUrl,
      gameThumbnail: gameTable.thumbnail,
      tribeId: compGameLogTable.groupId,
      tribeName: groupTable.name,
      isWinner: compGameLogTable.isWinner,
      isTie: compGameLogTable.isTie,
    })
    .from(compGameLogTable)
    .innerJoin(groupTable, eq(compGameLogTable.groupId, groupTable.id))
    .leftJoin(gameTable, eq(compGameLogTable.gameId, gameTable.id))
    .where(eq(compGameLogTable.profileId, profileId));

  const counts: FilteredCounts = {
    numGames: 0,
    numWins: 0,
    numLoss: 0,
    numTied: 0,
  };
  const gamesMap = new Map<number, AvailableGame>();
  const tribesMap = new Map<string, AvailableTribe>();
  // Count once per session, not per row
  const countedSessions = new Set<string>();
  for (const r of historyRows) {
    if (!countedSessions.has(r.sessionId)) {
      countedSessions.add(r.sessionId);
      if (r.isWinner) counts.numWins += 1;
      else counts.numLoss += 1;
      if (r.isTie) counts.numTied += 1;
    }
    if (!gamesMap.has(r.gameId)) {
      gamesMap.set(r.gameId, {
        gameId: r.gameId,
        gameTitle: r.gameTitle,
        gameImage: r.gameThumbnail ?? r.gameImage,
      });
    }
    if (!tribesMap.has(r.tribeId)) {
      tribesMap.set(r.tribeId, { tribeId: r.tribeId, tribeName: r.tribeName });
    }
  }
  counts.numGames = counts.numWins + counts.numLoss;

  const availableGames = [...gamesMap.values()].sort((a, b) =>
    a.gameTitle.localeCompare(b.gameTitle),
  );
  const availableTribes = [...tribesMap.values()].sort((a, b) =>
    a.tribeName.localeCompare(b.tribeName),
  );

  return { counts, availableGames, availableTribes };
}

async function queryRecentGamesPage(
  profileId: number,
  page: number,
  pageSize: number,
  filters: RecentGamesFilters,
): Promise<RecentGamesPage> {
  // Session result filter
  const resultWhere =
    filters.result === "won"
      ? eq(compGameLogTable.isWinner, true)
      : filters.result === "lost"
        ? eq(compGameLogTable.isWinner, false)
        : filters.result === "tie"
          ? eq(compGameLogTable.isTie, true)
          : undefined;

  // Game-type: coop or comp. true is cooperative, false is competitive
  const gameTypeWhere =
    filters.gameType === "cooperative"
      ? eq(compGameLogTable.coop, true)
      : filters.gameType === "competitive"
        ? eq(compGameLogTable.coop, false)
        : undefined;

  // Rated: whether the session was rated or not
  // whether the sessions "score" contributes to their overall WPA
  const ratingWhere =
    filters.rating === "rated"
      ? eq(compGameLogTable.isVp, true)
      : filters.rating === "unrated"
        ? eq(compGameLogTable.isVp, false)
        : undefined;

  const filterWhere = and(
    eq(compGameLogTable.profileId, profileId),
    resultWhere,
    gameTypeWhere,
    ratingWhere,
    filters.gameIds.length > 0
      ? inArray(compGameLogTable.gameId, filters.gameIds)
      : undefined,
    filters.tribeIds.length > 0
      ? inArray(compGameLogTable.groupId, filters.tribeIds)
      : undefined,
    filters.from ? gte(compGameLogTable.datePlayed, filters.from) : undefined,
    filters.to ? lte(compGameLogTable.datePlayed, filters.to) : undefined,
  );

  // 1. Page of DISTINCT sessions the user played in, filtered + ordered.
  const pageRows = await db
    .select({
      sessionId: compGameLogTable.sessionId,
      datePlayed: max(compGameLogTable.datePlayed),
      createdAt: max(compGameLogTable.createdAt),
    })
    .from(compGameLogTable)
    .where(filterWhere)
    .groupBy(compGameLogTable.sessionId)
    .orderBy(
      // Sort by date played first; fall back to session create time
      desc(max(compGameLogTable.datePlayed)),
      desc(max(compGameLogTable.createdAt)),
    )
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  // Count distinct sessions so the page count matches the grouped rows above.
  const [{ total }] = await db
    .select({ total: countDistinct(compGameLogTable.sessionId) })
    .from(compGameLogTable)
    .where(filterWhere);

  // 2. Full player rows for just this page's sessions.
  const sessionIds = pageRows.map((r) => r.sessionId);
  const rawRows =
    sessionIds.length > 0 ? await playerRowsForSessions(sessionIds) : [];
  const sessions = rawRows.map(({ gameThumbnail, ...row }) => ({
    ...row,
    gameImage: gameThumbnail ?? row.gameImage,
    // Nullable in the database, though every session write sets them
    isAnonymous: row.isAnonymous ?? false,
    coop: row.coop ?? false,
    position: row.position ?? 0,
    isWinner: row.isWinner ?? false,
    isTie: row.isTie ?? false,
    isHighScore: row.isHighScore ?? false,
  }));

  // 3. Counts + filter options come from the profile-wide summary, which is
  //    cached separately so filter/page changes don't re-scan the full history.
  const { counts, availableGames, availableTribes } =
    await queryProfileHistorySummary(profileId);

  const expansions = await expansionsForSessions(sessionIds);

  return {
    sessions,
    totalSessions: total,
    counts,
    availableGames,
    availableTribes,
    expansions,
  };
}

// Sorts the session array in a common format, so regardless of the order in which
// filter was selected in, the displayed list will always be the same
function normaliseFilters(filters: RecentGamesFilters): RecentGamesFilters {
  return {
    result: filters.result,
    gameType: filters.gameType,
    rating: filters.rating,
    gameIds: [...filters.gameIds].sort((a, b) => a - b),
    tribeIds: [...filters.tribeIds].sort((a, b) => a.localeCompare(b)),
    from: filters.from,
    to: filters.to,
  };
}

export async function fetchRecentGamesPage(
  profileId: number,
  page: number,
  pageSize: number,
  filters: RecentGamesFilters,
) {
  if (!(await canViewProfileStats(profileId))) {
    return { success: false, message: "This profile is private" };
  }

  try {
    const data = await queryRecentGamesPage(
      profileId,
      page,
      pageSize,
      normaliseFilters(filters),
    );
    return { success: true, data };
  } catch (error) {
    console.error("Failed to retrieve paginated recent games", error);
    return {
      success: false,
      message: "Failed to retrieve recent games",
    };
  }
}
