import { relations } from "drizzle-orm";
import {
  bigint,
  foreignKey,
  pgTable,
  primaryKey,
  smallint,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { profileTable } from "./profile";
import { groupTable } from "./group";
import { roleTable } from "@/db/schema/role";

export const profileGroupTable = pgTable(
  "profile_group",
  {
    id: bigint("id", { mode: "number" }).generatedByDefaultAsIdentity(),
    profileId: bigint("profile_id", { mode: "number" }).notNull(),
    groupId: uuid("group_id").defaultRandom().notNull(),
    roleId: smallint("role_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.groupId],
      foreignColumns: [groupTable.id],
      name: "profile_group_group_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    foreignKey({
      columns: [t.profileId],
      foreignColumns: [profileTable.id],
      name: "profile_group_profile_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    foreignKey({
      columns: [t.roleId],
      foreignColumns: [roleTable.id],
      name: "profile_group_role_id_fkey",
    }).onUpdate("cascade"),
    primaryKey({
      columns: [t.profileId, t.groupId],
      name: "profile_group_pkey",
    }),
  ],
).enableRLS();

export const profileGroupRelations = relations(
  profileGroupTable,
  ({ one }) => ({
    profile: one(profileTable, {
      fields: [profileGroupTable.profileId],
      references: [profileTable.id],
    }),
    group: one(groupTable, {
      fields: [profileGroupTable.groupId],
      references: [groupTable.id],
    }),
    role: one(roleTable, {
      fields: [profileGroupTable.roleId],
      references: [roleTable.id],
    }),
  }),
);

export type SelectProfileGroup = typeof profileGroupTable.$inferSelect;
