"use server";

import { gameTable } from "@/db/schema/game";
import { gameCategoryTable } from "@/db/schema/gameCategory";
import { gameMechanicTable } from "@/db/schema/gameMechanic";
import { juncGameCategoryTable } from "@/db/schema/juncGameCategory";
import { juncGameMechanicTable } from "@/db/schema/juncGameMechanic";
import { db } from "@/utils/db";
import { requireAuth, requireTribeMembership } from "@/utils/auth";
import { eq } from "drizzle-orm";
import {
  getTribeMembersCached,
  getTribeDetailsCached,
  getTribeGameSessionsCached,
  getRollingPlayerStatsByGroupCached,
  getDailyPlayerStatsByGroupCached,
  getMonthlyPlayerStatsByGroupCached,
  getTribeMemberElosCached,
} from "./data";

export async function getTribeMembers(groupId: string) {
  await requireTribeMembership(groupId);
  return getTribeMembersCached(groupId);
}

export async function getTribeDetails(groupId: string) {
  await requireTribeMembership(groupId);
  return getTribeDetailsCached(groupId);
}

export async function getTribeGameSessions(groupId: string) {
  await requireTribeMembership(groupId);
  return getTribeGameSessionsCached(groupId);
}

export async function getTribeMemberElos(groupId: string) {
  await requireTribeMembership(groupId);
  return getTribeMemberElosCached(groupId);
}

// ========================================
// HISTORICAL PLAYER STATS
// ========================================
export async function getRollingPlayerStats(groupId: string) {
  await requireTribeMembership(groupId);
  return getRollingPlayerStatsByGroupCached(groupId);
}

export async function getDailyPlayerStats(groupId: string) {
  await requireTribeMembership(groupId);
  return getDailyPlayerStatsByGroupCached(groupId);
}

export async function getMonthlyPlayerStats(groupId: string) {
  await requireTribeMembership(groupId);
  return getMonthlyPlayerStatsByGroupCached(groupId);
}

// ========================================
// GAME DETAILS WITH CATEGORIES & MECHANICS
// ========================================
export async function getGameDetailsWithMeta(gameId: number) {
  await requireAuth();

  const [gameRows, categoryRows, mechanicRows] = await Promise.all([
    db.select().from(gameTable).where(eq(gameTable.id, gameId)),
    db
      .select({ category: gameCategoryTable.category })
      .from(juncGameCategoryTable)
      .leftJoin(
        gameCategoryTable,
        eq(juncGameCategoryTable.categoryId, gameCategoryTable.id),
      )
      .where(eq(juncGameCategoryTable.gameId, gameId)),
    db
      .select({ mechanic: gameMechanicTable.mechanic })
      .from(juncGameMechanicTable)
      .leftJoin(
        gameMechanicTable,
        eq(juncGameMechanicTable.mechanicId, gameMechanicTable.id),
      )
      .where(eq(juncGameMechanicTable.gameId, gameId)),
  ]);

  const game = gameRows[0] ?? null;
  const categories = categoryRows
    .map((r) => r.category)
    .filter((c): c is string => c !== null);
  const mechanics = mechanicRows
    .map((r) => r.mechanic)
    .filter((m): m is string => m !== null);

  return { game, categories, mechanics };
}
