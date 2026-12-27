import { relations, sql } from "drizzle-orm";
import {
  bigint,
  date,
  foreignKey,
  pgTable,
  real,
  smallint,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { profileTable } from "./profile";
import { groupTable } from "./group";

export const histMonthlyPlayerStatsTable = pgTable(
  "hist_monthly_player_stats",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedByDefaultAsIdentity({
        name: "hist_daily_player_stats_duplicate_id_seq",
      }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    profileId: bigint("profile_id", { mode: "number" }).notNull(),
    groupId: uuid("group_id").notNull(),
    sessionsPlayed: bigint("sessions_played", { mode: "number" }).notNull(),
    score: real("score").notNull(),
    winRate: real("win_rate")
      .default(sql`'0'`)
      .notNull(),
    snapshotDate: date("snapshot_date").notNull(),
    year: smallint("year").notNull(),
    month: smallint("month").notNull(),
    day: smallint("day").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.groupId],
      foreignColumns: [groupTable.id],
      name: "hist_daily_player_stats_duplicate_group_id_fkey",
    }).onUpdate("cascade"),
    foreignKey({
      columns: [t.profileId],
      foreignColumns: [profileTable.id],
      name: "hist_daily_player_stats_duplicate_profile_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
).enableRLS();

export const histMonthlyPlayerStatsTableRelations = relations(
  histMonthlyPlayerStatsTable,
  ({ one }) => ({
    profile: one(profileTable, {
      fields: [histMonthlyPlayerStatsTable.profileId],
      references: [profileTable.id],
    }),
    group: one(groupTable, {
      fields: [histMonthlyPlayerStatsTable.profileId],
      references: [groupTable.id],
    }),
  }),
);

export type SelectHistMonthlyPlayerStats =
  typeof histMonthlyPlayerStatsTable.$inferSelect;
