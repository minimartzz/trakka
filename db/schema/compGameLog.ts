import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { profileTable } from "./profile";
import { groupTable } from "./group";
import { relations, sql } from "drizzle-orm";

export const compGameLogTable = pgTable(
  "comp_game_log",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedByDefaultAsIdentity(),
    sessionId: varchar("session_id").notNull(),
    datePlayed: date("date_played").notNull(),
    gameId: integer("game_id").notNull(),
    gameTitle: text("game_title").notNull(),
    gameWeight: numeric("game_weight").notNull(),
    gameLength: integer("game_length").notNull(),
    numPlayers: smallint("num_players").notNull(),
    profileId: bigint("profile_id", { mode: "number" }).notNull(),
    groupId: uuid("group_id").notNull(),
    isVp: boolean("is_vp").notNull(),
    victoryPoints: integer("victory_points"),
    isWinner: boolean("is_winner"),
    position: smallint("position"),
    winContrib: smallint("win_contrib"),
    score: real("score"),
    highScore: boolean("high_score"),
    quarter: smallint("quarter").notNull(),
    month: smallint("month").notNull(),
    year: smallint("year").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdBy: bigint("created_by", { mode: "number" }),
    isFirstPlay: boolean("is_first_play").default(false).notNull(),
    isTie: boolean("is_tie"),
    teamId: smallint("team_id"),
    coop: boolean("coop").default(false),
    sessionDescription: text("session_description"),
    rating: smallint("rating"),
    // Elo for this game before/after this session, and the Rated Sessions of
    // this game the player had played before it. Null when the session
    // doesn't affect Elo. Rewritten by replays (see docs/ELO.md).
    eloBefore: numeric("elo_before", { mode: "number" }),
    eloAfter: numeric("elo_after", { mode: "number" }),
    eloSessionsBefore: smallint("elo_sessions_before"),
  },
  (t) => [
    // Elo replays load one game's rows from a date onwards.
    index("comp_game_log_game_date_idx").on(t.gameId, t.datePlayed),
    // Recent-games driver: filter by profile, order by date. Turns the per-user
    // page query into an index range scan instead of a table scan.
    index("comp_game_log_profile_date_idx").on(
      t.profileId,
      t.datePlayed.desc().nullsFirst(),
    ),
    // Fetching all players for a page's sessions (standings) joins on session_id.
    index("comp_game_log_session_idx").on(t.sessionId),
    foreignKey({
      columns: [t.createdBy],
      foreignColumns: [profileTable.id],
      name: "comp_game_log_created_by_fkey",
    }).onUpdate("cascade"),
    foreignKey({
      columns: [t.groupId],
      foreignColumns: [groupTable.id],
      name: "comp_game_log_group_id_fkey",
    }).onUpdate("cascade"),
    foreignKey({
      columns: [t.profileId],
      foreignColumns: [profileTable.id],
      name: "comp_game_log_profile_id_fkey",
    }).onUpdate("cascade"),
    unique("comp_game_log_id_key").on(t.id),
    check("comp_game_log_rating_check", sql`(rating >= 0) AND (rating <= 5)`),
  ],
).enableRLS();

export const compGameLogTableRelations = relations(
  compGameLogTable,
  ({ one }) => ({
    profile: one(profileTable, {
      fields: [compGameLogTable.profileId],
      references: [profileTable.id],
    }),
    group: one(groupTable, {
      fields: [compGameLogTable.groupId],
      references: [groupTable.id],
    }),
  }),
);

export type SelectCompGameLog = typeof compGameLogTable.$inferSelect;
