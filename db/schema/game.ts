import { juncGameCategoryTable } from "@/db/schema/juncGameCategory";
import { juncGameFamilyTable } from "@/db/schema/juncGameFamily";
import { juncGameMechanicTable } from "@/db/schema/juncGameMechanic";
import { relations } from "drizzle-orm";
import {
  index,
  integer,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const gameTable = pgTable(
  "game",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    name: text("name").notNull(),
    imageUrl: text("image_url"),
    thumbnail: text("thumbnail"),
    yearPublished: smallint("year_published").notNull(),
    description: text("description").notNull(),
    rating: real("rating").notNull(),
    weight: real("weight").notNull(),
    minPlayers: smallint("min_players"),
    maxPlayers: smallint("max_players"),
    recPlayers: text("rec_players"),
    playingTime: smallint("playing_time"),
    minPlayingTime: smallint("min_playing_time"),
    maxPlayingTime: smallint("max_playing_time"),
    minAge: smallint("min_age"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("game_name_trgm").using("gin", t.name.op("gin_trgm_ops"))],
).enableRLS();

export const gameRelations = relations(gameTable, ({ many }) => ({
  juncGameCategory: many(juncGameCategoryTable),
  juncGameMechanic: many(juncGameMechanicTable),
  juncGameFamily: many(juncGameFamilyTable),
}));

export type SelectGame = typeof gameTable.$inferSelect;
