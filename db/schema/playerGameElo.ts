import { gameTable } from "@/db/schema/game";
import { relations } from "drizzle-orm";
import {
  bigint,
  foreignKey,
  integer,
  numeric,
  pgTable,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { profileTable } from "./profile";

// Each player's current Elo per game. A cached snapshot of the latest
// elo_after in comp_game_log; a replay can always rebuild it.
export const playerGameEloTable = pgTable(
  "player_game_elo",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedByDefaultAsIdentity(),
    profileId: bigint("profile_id", { mode: "number" }).notNull(),
    gameId: integer("game_id").notNull(),
    elo: numeric("elo", { mode: "number" }).notNull(),
    sessionsPlayed: bigint("sessions_played", { mode: "number" }).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("player_game_elo_profile_game_idx").on(t.profileId, t.gameId),
    foreignKey({
      columns: [t.gameId],
      foreignColumns: [gameTable.id],
      name: "player_game_elo_game_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    foreignKey({
      columns: [t.profileId],
      foreignColumns: [profileTable.id],
      name: "player_game_elo_profile_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
).enableRLS();

export const playerGameEloRelations = relations(
  playerGameEloTable,
  ({ one }) => ({
    profile: one(profileTable, {
      fields: [playerGameEloTable.profileId],
      references: [profileTable.id],
    }),
  }),
);

export type SelectPlayerGameElo = typeof playerGameEloTable.$inferSelect;
