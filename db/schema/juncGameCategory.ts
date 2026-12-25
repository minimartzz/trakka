import { gameTable } from "@/db/schema/game";
import { gameCategoryTable } from "@/db/schema/gameCategory";
import { relations } from "drizzle-orm";
import {
  bigint,
  foreignKey,
  integer,
  pgTable,
  timestamp,
} from "drizzle-orm/pg-core";

export const juncGameCategoryTable = pgTable(
  "junc_game_category",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedByDefaultAsIdentity(),
    gameId: integer("game_id").notNull(),
    categoryId: integer("category_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.categoryId],
      foreignColumns: [gameCategoryTable.id],
      name: "junc_game_category_category_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    foreignKey({
      columns: [t.gameId],
      foreignColumns: [gameTable.id],
      name: "junc_game_category_game_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
).enableRLS();

export const juncGameCategoryRelations = relations(
  juncGameCategoryTable,
  ({ one }) => ({
    game: one(gameTable, {
      fields: [juncGameCategoryTable.gameId],
      references: [gameTable.id],
    }),
    category: one(gameCategoryTable, {
      fields: [juncGameCategoryTable.categoryId],
      references: [gameCategoryTable.id],
    }),
  }),
);

export type SelectJuncGameCategory = typeof juncGameCategoryTable.$inferSelect;
