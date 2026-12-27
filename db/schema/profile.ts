import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  foreignKey,
  index,
  jsonb,
  pgPolicy,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";
import { profileGroupTable } from "./profileGroup";
import { usersTable } from "@/db/schema/authUser";
import { groupInvitesTable } from "@/db/schema/groupInvites";
import { groupJoinRequestTable } from "@/db/schema/groupJoinRequests";
import { notificationsTable } from "@/db/schema/notifications";

// Favourite game selected from BGG search during onboarding
// Directly collected from BGG API, not from games table to isolate usage
// Stored as jsonb
export type FavouriteGame = {
  bggId: number;
  title: string;
  // Full BGG image, not the thumbnail - the account page renders these at
  // card size, where a thumbnail would upscale visibly.
  image: string | null;
};

// Tribes user requested to join, but not sent out yet
export type DraftTribe = {
  id: string;
  name: string;
  image: string;
  source: "invite" | "search";
};

// Stored information for users returning to the onboarding process midway
export type OnboardingDraft = {
  tribes?: DraftTribe[];
  favouriteGames?: FavouriteGame[];
};

export const profileTable = pgTable(
  "profile",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedByDefaultAsIdentity(),
    uuid: uuid("uuid"),
    firstName: varchar("first_name").notNull(),
    lastName: varchar("last_name").notNull(),
    email: text("email"),
    username: varchar("username").notNull(),
    description: text("description").notNull(),
    gender: varchar("gender", { enum: ["Male", "Female", "Others"] }).notNull(),
    image: text("image").notNull(),
    isAnonymous: boolean("is_anonymous").default(false),
    // Public player page (/player/[username]) visibility; owners can turn it off
    isPublic: boolean("is_public").notNull().default(true),
    // ==== Claim-related ====
    claimCode: text("claim_code"),
    // Pending-claim lock: Set to the claiming user's profile id while a claim
    // is awaiting tribe SuperAdmin approval. Only one user can hold the lock
    // at a time
    claimRequestedBy: bigint("claim_requested_by", { mode: "number" }),
    claimRequestedAt: timestamp("claim_requested_at", { withTimezone: true }),
    // ==== Onboarding-related ====
    onboardingStep: smallint("onboarding_step").default(sql`'0'`),
    // Onboarding checkpoint: NULL value indicates user has not completed the onboarding
    // process. Authenticated surface will return them back to /onboarding
    onboardingCompletedAt: timestamp("onboarding_completed_at", {
      withTimezone: true,
    }),
    onboardingDraft: jsonb("onboarding_draft")
      .$type<OnboardingDraft>()
      .notNull()
      .default({}),
    favouriteGames: jsonb("favourite_games")
      .$type<FavouriteGame[]>()
      .notNull()
      .default([]),
    // Dashboard showcase picks - one game id (or null for an empty slot) per
    // slot position, in slot order
    showcaseSlots: jsonb("showcase_slots")
      .$type<(number | null)[]>()
      .notNull()
      .default([]),
    connectedAccounts: jsonb("connected_accounts")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
  },
  (t) => [
    index("profile_first_name_trgm").using(
      "gin",
      t.firstName.op("gin_trgm_ops"),
    ),
    index("profile_full_name_trgm").using(
      "gin",
      sql`((((first_name)::text || ' '::text) || (last_name)::text))`,
    ),
    index("profile_last_name_trgm").using("gin", t.lastName.op("gin_trgm_ops")),
    index("profile_username_trgm").using("gin", t.username.op("gin_trgm_ops")),
    uniqueIndex("profile_uuid_key")
      .on(t.uuid)
      .where(sql`(uuid IS NOT NULL)`),
    foreignKey({
      columns: [t.claimRequestedBy],
      foreignColumns: [t.id],
      name: "profile_claim_requested_by_fkey",
    }).onUpdate("cascade"),
    foreignKey({
      columns: [t.uuid],
      foreignColumns: [usersTable.id],
      name: "profile_uuid_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
    unique("profile_username_key").on(t.username),
    unique("profile_claim_code_key").on(t.claimCode),
    pgPolicy("Users can read their own profile", {
      as: "permissive",
      for: "select",
      to: authenticatedRole,
      using: sql`(uuid = ( SELECT auth.uid() AS uid))`,
    }),
  ],
);

export const profileRelations = relations(profileTable, ({ many, one }) => ({
  profileGroup: many(profileGroupTable),
  usersTable: one(usersTable),
  groupInvites: many(groupInvitesTable),
  groupJoinRequests: many(groupJoinRequestTable),
  notifications: many(notificationsTable),
}));

export type SelectProfile = typeof profileTable.$inferSelect;
