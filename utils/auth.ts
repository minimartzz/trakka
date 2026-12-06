import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { db } from "@/utils/db";
import { profileGroupTable } from "@/db/schema/profileGroup";
import { getCallerProfileRow } from "@/utils/fetchServerUser";
import { getAuthUser } from "@/utils/supabase/server";

export const requireAuth = cache(async () => {
  const user = await getAuthUser();
  if (!user) throw new Error("Unauthorized");
  return user;
});

// The caller's place in a tribe; null for non-members and logged-out visitors
export const getTribeMembership = cache(async (groupId: string) => {
  const callerProfile = await getCallerProfileRow();
  if (!callerProfile) return null;

  const [membership] = await db
    .select({ roleId: profileGroupTable.roleId })
    .from(profileGroupTable)
    .where(
      and(
        eq(profileGroupTable.groupId, groupId),
        eq(profileGroupTable.profileId, callerProfile.id),
      ),
    );
  if (!membership) return null;

  return { profileId: callerProfile.id, roleId: membership.roleId };
});

export const requireTribeMembership = cache(async (groupId: string) => {
  const user = await requireAuth();

  const membership = await getTribeMembership(groupId);
  if (!membership) throw new Error("Forbidden");

  return { user, ...membership };
});

export const requireTribeAdmin = cache(async (groupId: string) => {
  const membership = await requireTribeMembership(groupId);
  if (![1, 2].includes(membership.roleId)) throw new Error("Forbidden");
  return membership;
});

export const requireTribeSuperAdmin = cache(async (groupId: string) => {
  const membership = await requireTribeMembership(groupId);
  if (membership.roleId !== 1) throw new Error("Forbidden");
  return membership;
});
