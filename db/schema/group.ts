import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { profileGroupTable } from "./profileGroup";
import { profileTable } from "@/db/schema/profile";
import { groupInvitesTable } from "@/db/schema/groupInvites";
import { groupJoinRequestTable } from "@/db/schema/groupJoinRequests";

export const groupTable = pgTable(
  "group",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name").notNull(),
    description: text("description").notNull(),
    gamesPlayed: integer("games_played").notNull().default(0),
    image: text("image").notNull(),
    isPublic: boolean("is_public").notNull().default(true),
    createdBy: bigint("created_by", { mode: "number" }).notNull(),
    dateCreated: date("date_created").notNull(),
    lastUpdated: date("last_updated").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("group_name_trgm").using("gin", t.name.op("gin_trgm_ops")),
    index("group_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
    foreignKey({
      columns: [t.createdBy],
      foreignColumns: [profileTable.id],
      name: "group_created_by_fkey",
    }).onUpdate("cascade"),
    unique("group_name_key").on(t.name),
  ],
).enableRLS();

export const groupTableRelations = relations(groupTable, ({ one, many }) => ({
  profileGroup: many(profileGroupTable),
  createdBy: one(profileTable, {
    fields: [groupTable.createdBy],
    references: [profileTable.id],
  }),
  groupInvites: many(groupInvitesTable),
  groupJoinRequests: many(groupJoinRequestTable),
}));

export type SelectGroup = typeof groupTable.$inferSelect;
