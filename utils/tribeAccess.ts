import { groupTable } from "@/db/schema/group";
import { getTribeMembership } from "@/utils/auth";
import { db } from "@/utils/db";
import { eq } from "drizzle-orm";

// Tribe visibility rules:
//     - Members: viewable
//     - Public: viewable if public
// Uncached: visibility change applies on the next request
export async function canViewTribe(groupId: string) {
  if (await getTribeMembership(groupId)) return true;

  const [tribe] = await db
    .select({ isPublic: groupTable.isPublic })
    .from(groupTable)
    .where(eq(groupTable.id, groupId));

  return Boolean(tribe?.isPublic);
}
