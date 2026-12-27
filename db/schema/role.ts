import {
  pgTable,
  smallint,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const roleTable = pgTable("role", {
  id: smallint("id").primaryKey().generatedByDefaultAsIdentity(),
  roleName: varchar("role_name").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
}).enableRLS();

export type SelectRole = typeof roleTable.$inferSelect;
