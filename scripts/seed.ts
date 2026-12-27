// Fills a freshly migrated local database with the accounts in
// tests/authz/accounts.ts. Run through scripts/localSupabase.sh.
// Runs once per database; `yarn supabase stop --no-backup` starts over.
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import {
  ACCOUNTS,
  assertLocalStack,
  PASSWORD,
  TRIBE_A,
  TRIBE_B,
} from "@/tests/authz/accounts";

config({ path: ".env.local" });

async function main() {
  assertLocalStack();

  // Imported after dotenv so DATABASE_URL is set when the client is created
  const { db } = await import("@/utils/db");
  const { groupTable } = await import("@/db/schema/group");
  const { profileTable } = await import("@/db/schema/profile");
  const { profileGroupTable } = await import("@/db/schema/profileGroup");
  const { roleTable } = await import("@/db/schema/role");

  const { auth } = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
  );

  // The baseline migration has no rows, so the Tribe Roles are added here
  await db.insert(roleTable).values([
    { id: 1, roleName: "SuperAdmin", description: "Full control of the Tribe" },
    { id: 2, roleName: "Admin", description: "Records and edits sessions" },
    { id: 3, roleName: "Member", description: "Plays in and views sessions" },
  ]);

  const profileIds: Record<string, number> = {};
  for (const [username, { email }] of Object.entries(ACCOUNTS)) {
    const { data, error } = await auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    if (error) throw error;

    const [profile] = await db
      .insert(profileTable)
      .values({
        uuid: data.user.id,
        firstName: username,
        lastName: "Seed",
        email,
        username,
        description: "",
        gender: "Others",
        image: "",
        // Without this every page redirects to /onboarding
        onboardingCompletedAt: new Date(),
      })
      .returning({ id: profileTable.id });
    profileIds[username] = profile.id;
  }

  // An Anonymous Player in Tribe A, with a Claim Link at /claim/seed-claim
  const [anonymous] = await db
    .insert(profileTable)
    .values({
      firstName: "Anonymous",
      lastName: "Seed",
      email: "",
      username: "anonymous",
      description: "",
      gender: "Others",
      image: "",
      isAnonymous: true,
      claimCode: "seed-claim",
    })
    .returning({ id: profileTable.id });

  const tribe = {
    description: "Seeded Tribe",
    image: "",
    dateCreated: "2026-01-01",
    lastUpdated: "2026-01-01",
  };
  await db.insert(groupTable).values([
    { ...tribe, id: TRIBE_A, name: "Tribe A", createdBy: profileIds.superAdmin },
    { ...tribe, id: TRIBE_B, name: "Tribe B", createdBy: profileIds.outsider },
  ]);

  await db.insert(profileGroupTable).values([
    ...Object.entries(ACCOUNTS).map(([username, { tribe, roleId }]) => ({
      profileId: profileIds[username],
      groupId: tribe,
      roleId,
    })),
    { profileId: anonymous.id, groupId: TRIBE_A, roleId: 3 },
  ]);

  console.log("Seeded Tribe A and Tribe B");
  process.exit(0);
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
