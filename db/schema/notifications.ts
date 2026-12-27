import { profileTable } from "@/db/schema/profile";
import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  foreignKey,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";

export const notificationsTable = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    profileId: bigint("profile_id", { mode: "number" }).notNull(),
    type: text("type").notNull(),
    data: jsonb("data"),
    isRead: boolean("is_read").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.profileId],
      foreignColumns: [profileTable.id],
      name: "notifications_profile_id_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    pgPolicy("Users can read their own notifications", {
      as: "permissive",
      for: "select",
      to: authenticatedRole,
      using: sql`(profile_id IN ( SELECT profile.id
   FROM profile
  WHERE (profile.uuid = ( SELECT auth.uid() AS uid))))`,
    }),
  ],
);

export const notificationsTableRelations = relations(
  notificationsTable,
  ({ one }) => ({
    profile: one(profileTable, {
      fields: [notificationsTable.profileId],
      references: [profileTable.id],
    }),
  }),
);

export type SelectNotifications = typeof notificationsTable.$inferSelect;
