import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { compGameLogTable } from "@/db/schema/compGameLog";
import { profileGroupTable } from "@/db/schema/profileGroup";

const { getAuthUser, getCallerProfileRow, select } = vi.hoisted(() => ({
  getAuthUser: vi.fn(),
  getCallerProfileRow: vi.fn(),
  select: vi.fn(),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("@/utils/fetchServerUser", () => ({ getCallerProfileRow }));
vi.mock("@/utils/supabase/server", () => ({ getAuthUser }));
vi.mock("@/utils/eloReplay", () => ({}));
vi.mock("@/utils/db", () => ({ db: { select } }));

import { fetchSessionForEdit } from "@/app/(generic)/session/edit/[sessionId]/action";

const TRIBE = "11111111-1111-4111-8111-111111111111";
const OTHER_TRIBE = "22222222-2222-4222-8222-222222222222";
const ADMIN = 102;
const MEMBER = 103;
const OUTSIDER = 104;

const sessions = [{ sessionId: "s1", groupId: TRIBE }];
const memberships = [
  { groupId: TRIBE, profileId: ADMIN, roleId: 2 },
  { groupId: TRIBE, profileId: MEMBER, roleId: 3 },
  { groupId: OTHER_TRIBE, profileId: OUTSIDER, roleId: 1 },
];

// Stands in for the database: rows holding every value in the where clause.
// Joins are skipped, and any other table is empty.
const from = (table: unknown) => {
  const rows: object[] =
    table === compGameLogTable
      ? sessions
      : table === profileGroupTable
        ? memberships
        : [];
  const query = {
    as: () => ({}),
    innerJoin: () => query,
    where: (condition: SQL) => {
      const { params } = new PgDialect().sqlToQuery(condition);
      const found = rows.filter((row) =>
        params.every((param) => Object.values(row).includes(param)),
      );
      return Object.assign(Promise.resolve(found), { orderBy: () => found });
    },
  };
  return query;
};

const fetchAs = (profileId: number | null, sessionId = "s1") => {
  getAuthUser.mockResolvedValue(profileId && { id: `auth-${profileId}` });
  getCallerProfileRow.mockResolvedValue(profileId && { id: profileId });
  return fetchSessionForEdit(sessionId);
};

describe("fetchSessionForEdit", () => {
  beforeEach(() => {
    select.mockReturnValue({ from });
  });

  it("gives the tribe's Admin the session", async () => {
    expect(await fetchAs(ADMIN)).toMatchObject({
      success: true,
      data: sessions,
    });
  });

  it.each([
    ["a Member", MEMBER],
    ["another tribe's SuperAdmin", OUTSIDER],
    ["a logged-out visitor", null],
  ])("gives %s nothing", async (_who, profileId) => {
    expect(await fetchAs(profileId)).toEqual({
      success: false,
      message: "You do not have permission to edit this session.",
    });
  });

  it("reports a missing session", async () => {
    expect(await fetchAs(ADMIN, "missing")).toEqual({
      success: false,
      message: "Session not found.",
    });
  });
});
