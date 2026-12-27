import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNTS, signIn, TRIBE_A } from "./accounts";

// The caller's cookies. Everything past them is real: Supabase Auth, RLS and
// the database.
const { session } = vi.hoisted(() => ({
  session: { cookies: new Map<string, string>() },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...session.cookies].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => session.cookies.set(name, value),
  }),
}));

import {
  requireTribeAdmin,
  requireTribeMembership,
  requireTribeSuperAdmin,
} from "@/utils/auth";

// One example per Tribe Role. The full action-by-role matrix is issue #60.
describe("Tribe Role guards", () => {
  beforeEach(() => {
    session.cookies = new Map();
  });

  it("lets a SuperAdmin through the SuperAdmin guard", async () => {
    session.cookies = await signIn(ACCOUNTS.superAdmin.email);
    expect(await requireTribeSuperAdmin(TRIBE_A)).toMatchObject({ roleId: 1 });
  });

  it("lets an Admin through the Admin guard but not the SuperAdmin guard", async () => {
    session.cookies = await signIn(ACCOUNTS.admin.email);
    expect(await requireTribeAdmin(TRIBE_A)).toMatchObject({ roleId: 2 });
    await expect(requireTribeSuperAdmin(TRIBE_A)).rejects.toThrow("Forbidden");
  });

  it("lets a Member through the membership guard but not the Admin guard", async () => {
    session.cookies = await signIn(ACCOUNTS.member.email);
    expect(await requireTribeMembership(TRIBE_A)).toMatchObject({ roleId: 3 });
    await expect(requireTribeAdmin(TRIBE_A)).rejects.toThrow("Forbidden");
  });

  it("stops another Tribe's SuperAdmin", async () => {
    session.cookies = await signIn(ACCOUNTS.outsider.email);
    await expect(requireTribeMembership(TRIBE_A)).rejects.toThrow("Forbidden");
  });

  it("stops a logged-out visitor", async () => {
    await expect(requireTribeMembership(TRIBE_A)).rejects.toThrow(
      "Unauthorized",
    );
  });
});
