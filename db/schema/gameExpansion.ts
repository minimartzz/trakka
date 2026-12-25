import { gameTable } from "@/db/schema/game";
import { relations } from "drizzle-orm";
import {
  foreignKey,
  integer,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const gameExpansionTable = pgTable(
  "game_expansion",
  {
    id: integer("id").primaryKey().notNull(),
    name: text("name").notNull(),
    imageUrl: text("image_url"),
    thumbnail: text("thumbnail"),
    yearPublished: smallint("year_published"),
    weight: real("weight"),
    baseGameId: integer("base_game_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.baseGameId],
      foreignColumns: [gameTable.id],
      name: "game_expansion_base_game_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
).enableRLS();

export const gameExpansionRelations = relations(
  gameExpansionTable,
  ({ one }) => ({
    baseGame: one(gameTable, {
      fields: [gameExpansionTable.baseGameId],
      references: [gameTable.id],
    }),
  }),
);

export type SelectGameExpansion = typeof gameExpansionTable.$inferSelect;
