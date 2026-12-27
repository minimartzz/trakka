import { gameTable } from "@/db/schema/game";
import { gameMechanicTable } from "@/db/schema/gameMechanic";
import { relations } from "drizzle-orm";
import {
  bigint,
  foreignKey,
  integer,
  pgTable,
  timestamp,
} from "drizzle-orm/pg-core";

export const juncGameMechanicTable = pgTable(
  "junc_game_mechanic",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedByDefaultAsIdentity(),
    gameId: integer("game_id").notNull(),
    mechanicId: integer("mechanic_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.gameId],
      foreignColumns: [gameTable.id],
      name: "junc_game_mechanic_game_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    foreignKey({
      columns: [t.mechanicId],
      foreignColumns: [gameMechanicTable.id],
      name: "junc_game_mechanic_mechanic_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
).enableRLS();

export const juncGameMechanicRelations = relations(
  juncGameMechanicTable,
  ({ one }) => ({
    game: one(gameTable, {
      fields: [juncGameMechanicTable.gameId],
      references: [gameTable.id],
    }),
    mechanic: one(gameMechanicTable, {
      fields: [juncGameMechanicTable.mechanicId],
      references: [gameMechanicTable.id],
    }),
  }),
);

export type SelectJuncGameMechanic = typeof juncGameMechanicTable.$inferSelect;
