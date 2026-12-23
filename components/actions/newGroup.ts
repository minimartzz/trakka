"use server";

import { groupTable } from "@/db/schema/group";
import { profileGroupTable } from "@/db/schema/profileGroup";
import { Roles } from "@/lib/interfaces";
import { db } from "@/utils/db";
import { getCallerProfileRow } from "@/utils/fetchServerUser";

type NewTribe = Pick<
  typeof groupTable.$inferInsert,
  "id" | "name" | "description" | "image" | "dateCreated"
>;
type NewTribeMember = { profileId: number; roleId: number };

// Anyone can call this with any data, so the creator comes from the session and
// every member row goes into the new tribe, whatever else was sent.
export async function createTribe(
  tribe: NewTribe,
  members: NewTribeMember[],
) {
  try {
    const caller = await getCallerProfileRow();
    if (!caller) return { success: false };

    const validRoles = Object.values(Roles);
    if (members.some((m) => !validRoles.includes(m.roleId))) {
      return { success: false };
    }
    if (
      !members.some(
        (m) => m.profileId === caller.id && m.roleId === Roles.SuperAdmin,
      )
    ) {
      return { success: false };
    }

    return await db.transaction(async (tx) => {
      const tribeResult = await tx
        .insert(groupTable)
        .values({
          id: tribe.id,
          name: tribe.name,
          description: tribe.description,
          image: tribe.image,
          dateCreated: tribe.dateCreated,
          lastUpdated: tribe.dateCreated,
          createdBy: caller.id,
        })
        .returning();
      if (tribeResult.length === 0) {
        throw new Error("Failed to insert tribe");
      }

      const tribePlayerResult = await tx
        .insert(profileGroupTable)
        .values(
          members.map((m) => ({
            profileId: m.profileId,
            groupId: tribe.id,
            roleId: m.roleId,
          })),
        )
        .returning();
      if (tribePlayerResult.length === 0) {
        throw new Error("Failed to insert player-tribe");
      }

      return { success: true };
    });
  } catch (error) {
    console.error("Failed to insert in DB to create Tribe");
    return { success: false };
  }
}
