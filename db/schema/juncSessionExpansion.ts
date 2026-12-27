import { gameExpansionTable } from "@/db/schema/gameExpansion";
import { relations } from "drizzle-orm";
import {
  bigint,
  foreignKey,
  integer,
  pgTable,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const juncSessionExpansionTable = pgTable(
  "junc_session_expansion",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedByDefaultAsIdentity(),
    sessionId: varchar("session_id").notNull(),
    expansionId: integer("expansion_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.expansionId],
      foreignColumns: [gameExpansionTable.id],
      name: "junc_session_expansion_expansion_id_fkey",
    }).onUpdate("cascade"),
  ],
).enableRLS();

export const juncSessionExpansionRelations = relations(
  juncSessionExpansionTable,
  ({ one }) => ({
    expansion: one(gameExpansionTable, {
      fields: [juncSessionExpansionTable.expansionId],
      references: [gameExpansionTable.id],
    }),
  }),
);

export type SelectJuncSessionExpansion =
  typeof juncSessionExpansionTable.$inferSelect;
