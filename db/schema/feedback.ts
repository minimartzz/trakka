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

export const feedbackTable = pgTable(
  "feedback",
  {
    id: uuid("id").primaryKey().notNull().defaultRandom(),
    profileId: bigint("profile_id", { mode: "number" }).notNull(),
    feedback: text("feedback").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.profileId],
      foreignColumns: [profileTable.id],
      name: "feedback_profile_id_fkey",
    }).onUpdate("cascade"),
  ],
).enableRLS();

export const feedbackTableRelations = relations(feedbackTable, ({ one }) => ({
  profile: one(profileTable, {
    fields: [feedbackTable.profileId],
    references: [profileTable.id],
  }),
}));

export type SelectFeedback = typeof feedbackTable.$inferSelect;
