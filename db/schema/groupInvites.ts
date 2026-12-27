import { groupTable } from "@/db/schema/group";
import { profileTable } from "@/db/schema/profile";
import { relations } from "drizzle-orm";
import {
  bigint,
  foreignKey,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const groupInvitesTable = pgTable(
  "group_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id").notNull(),
    code: text("code").notNull(),
    createdBy: bigint("created_by", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.createdBy],
      foreignColumns: [profileTable.id],
      name: "group_invites_created_by_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    foreignKey({
      columns: [t.groupId],
      foreignColumns: [groupTable.id],
      name: "group_invites_group_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    unique("group_invites_code_key").on(t.code),
  ],
).enableRLS();

export const groupInvitesTableRelations = relations(
  groupInvitesTable,
  ({ one }) => ({
    createdBy: one(profileTable, {
      fields: [groupInvitesTable.createdBy],
      references: [profileTable.id],
    }),
    group: one(groupTable, {
      fields: [groupInvitesTable.groupId],
      references: [groupTable.id],
    }),
  }),
);

export type SelectGroupInvites = typeof groupInvitesTable.$inferSelect;
