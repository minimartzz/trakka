import { gameTable } from "@/db/schema/game";
import { gameFamilyTable } from "@/db/schema/gameFamily";
import { relations } from "drizzle-orm";
import {
  bigint,
  foreignKey,
  integer,
  pgTable,
  timestamp,
} from "drizzle-orm/pg-core";

export const juncGameFamilyTable = pgTable(
  "junc_game_family",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedByDefaultAsIdentity(),
    gameId: integer("game_id").notNull(),
    familyId: integer("family_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.familyId],
      foreignColumns: [gameFamilyTable.id],
      name: "junc_game_family_family_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    foreignKey({
      columns: [t.gameId],
      foreignColumns: [gameTable.id],
      name: "junc_game_family_game_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
).enableRLS();

export const juncGameFamilyRelations = relations(
  juncGameFamilyTable,
  ({ one }) => ({
    game: one(gameTable, {
      fields: [juncGameFamilyTable.gameId],
      references: [gameTable.id],
    }),
    family: one(gameFamilyTable, {
      fields: [juncGameFamilyTable.familyId],
      references: [gameFamilyTable.id],
    }),
  }),
);

export type SelectJuncGameFamily = typeof juncGameFamilyTable.$inferSelect;
