import { relations, sql } from "drizzle-orm";
import {
  bigint,
  date,
  foreignKey,
  pgTable,
  real,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { profileTable } from "./profile";
import { groupTable } from "./group";

export const rollingPlayerStatsTable = pgTable(
  "rolling_player_stats",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedByDefaultAsIdentity(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    profileId: bigint("profile_id", { mode: "number" }).notNull(),
    groupId: uuid("group_id").notNull(),
    sessionsPlayed: bigint("sessions_played", { mode: "number" })
      .default(sql`'1'`)
      .notNull(),
    rollingScore: real("rolling_score")
      .default(sql`'0'`)
      .notNull(),
    sessionsWon: bigint("sessions_won", { mode: "number" })
      .default(sql`'0'`)
      .notNull(),
    unratedSessionsPlayed: bigint("unrated_sessions_played", { mode: "number" })
      .default(sql`'0'`)
      .notNull(),
    unratedSessionsWon: bigint("unrated_sessions_won", { mode: "number" })
      .default(sql`'0'`)
      .notNull(),
    latestSession: date("latest_session").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.groupId],
      foreignColumns: [groupTable.id],
      name: "rolling_player_stats_group_id_fkey",
    }).onUpdate("cascade"),
    foreignKey({
      columns: [t.profileId],
      foreignColumns: [profileTable.id],
      name: "rolling_player_stats_profile_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    unique("rolling_player_stats_profile_group_idx").on(t.profileId, t.groupId),
  ],
).enableRLS();

export const rollingPlayerStats = relations(
  rollingPlayerStatsTable,
  ({ one }) => ({
    profile: one(profileTable, {
      fields: [rollingPlayerStatsTable.profileId],
      references: [profileTable.id],
    }),
    group: one(groupTable, {
      fields: [rollingPlayerStatsTable.groupId],
      references: [groupTable.id],
    }),
  }),
);

export type SelectRollingPlayerStats =
  typeof rollingPlayerStatsTable.$inferSelect;
