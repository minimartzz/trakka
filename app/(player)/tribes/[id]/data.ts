import { groupTable } from "@/db/schema/group";
import { profileTable } from "@/db/schema/profile";
import { profileGroupTable } from "@/db/schema/profileGroup";
import { db } from "@/utils/db";
import type { TribePageMember } from "@/utils/tribePage";
import { eq } from "drizzle-orm";
import { cache } from "react";

// Postgres throws on a malformed uuid, so a mistyped link has to stop here
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Public tribe information - uncached
// Changes to visibility of tribe need to be updated immediately
// React's cache() shares the one lookup between generateMetadata and the page
export const getPublicTribe = cache(async (id: string) => {
  if (!UUID.test(id)) return null;
  const [tribe] = await db
    .select({
      id: groupTable.id,
      name: groupTable.name,
      description: groupTable.description,
      image: groupTable.image,
      dateCreated: groupTable.dateCreated,
      isPublic: groupTable.isPublic,
    })
    .from(groupTable)
    .where(eq(groupTable.id, id));
  return tribe ?? null;
});

export type PublicTribe = NonNullable<
  Awaited<ReturnType<typeof getPublicTribe>>
>;

// Members profile's that are private are removed from highlights
export async function getTribePageMembers(
  groupId: string,
): Promise<TribePageMember[]> {
  const members = await db
    .select({
      profileId: profileTable.id,
      username: profileTable.username,
      image: profileTable.image,
      isAnonymous: profileTable.isAnonymous,
      isPublic: profileTable.isPublic,
      roleId: profileGroupTable.roleId,
    })
    .from(profileGroupTable)
    .innerJoin(profileTable, eq(profileGroupTable.profileId, profileTable.id))
    .where(eq(profileGroupTable.groupId, groupId));
  return members.map((m) => ({ ...m, isAnonymous: m.isAnonymous ?? false }));
}
