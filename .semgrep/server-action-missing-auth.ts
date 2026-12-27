"use server";

// Fixture for server-action-missing-auth.yaml. CI runs it with `semgrep --test`.
import { getAuthUser } from "@/utils/supabase/server";
import { requireTribeAdmin } from "@/utils/auth";

// ruleid: server-action-missing-auth
export async function noGuard(groupId: string) {
  return groupId;
}

// ruleid: server-action-missing-auth
export const noGuardArrow = async (groupId: string): Promise<string> => {
  return groupId;
};

// ruleid: server-action-missing-auth
export async function trustsTheCaller(
  userId: number,
): Promise<{ success: boolean }> {
  try {
    return { success: userId > 0 };
  } catch {
    return { success: false };
  }
}

// ok: server-action-missing-auth
export async function guarded(groupId: string) {
  await requireTribeAdmin(groupId);
  return groupId;
}

// ok: server-action-missing-auth
export async function guardedInTry(): Promise<{ success: boolean }> {
  try {
    const user = await getAuthUser();
    return { success: Boolean(user) };
  } catch {
    return { success: false };
  }
}

// ok: server-action-missing-auth
async function notExported(groupId: string) {
  return groupId;
}
