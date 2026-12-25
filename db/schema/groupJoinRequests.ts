import { groupTable } from "@/db/schema/group";
import { profileTable } from "@/db/schema/profile";
import { relations } from "drizzle-orm";
import {
  bigint,
  foreignKey,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const groupJoinRequestTable = pgTable(
  "group_join_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id").notNull(),
    profileId: bigint("profile_id", { mode: "number" }).notNull(),
    status: text("status").default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.profileId],
      foreignColumns: [profileTable.id],
      name: "group_join_requests_profile_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    foreignKey({
      columns: [t.groupId],
      foreignColumns: [groupTable.id],
      name: "group_join_requests_group_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
).enableRLS();

export const groupJoinRequestTableRelations = relations(
  groupJoinRequestTable,
  ({ one }) => ({
    profile: one(profileTable, {
      fields: [groupJoinRequestTable.profileId],
      references: [profileTable.id],
    }),
    group: one(groupTable, {
      fields: [groupJoinRequestTable.groupId],
      references: [groupTable.id],
    }),
  }),
);

export type SelectGroupJoinRequest = typeof groupJoinRequestTable.$inferSelect;
