import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAuthUser, getCallerProfileRow, insert, rpc, select } = vi.hoisted(
  () => ({
    getAuthUser: vi.fn(),
    getCallerProfileRow: vi.fn(),
    insert: vi.fn(),
    rpc: vi.fn(),
    select: vi.fn(),
  }),
);
vi.mock("@/utils/fetchServerUser", () => ({ getCallerProfileRow }));
vi.mock("@/utils/supabase/server", () => ({
  getAuthUser,
  createClient: async () => ({ rpc }),
}));
vi.mock("@/utils/db", () => ({ db: { insert, select } }));

import { updateTribeRequests } from "@/components/actions/tribeRequests";

const TRIBE = "11111111-1111-4111-8111-111111111111";
const OTHER_TRIBE = "22222222-2222-4222-8222-222222222222";
const SUPER_ADMIN = 101;
const ADMIN = 102;
const MEMBER = 103;
const OUTSIDER = 104;
const REQUESTER = 105;

const memberships = [
  { groupId: TRIBE, profileId: SUPER_ADMIN, roleId: 1 },
  { groupId: TRIBE, profileId: ADMIN, roleId: 2 },
  { groupId: TRIBE, profileId: MEMBER, roleId: 3 },
  { groupId: OTHER_TRIBE, profileId: OUTSIDER, roleId: 1 },
];

const decideAs = (profileId: number | null, decision: string) => {
  getAuthUser.mockResolvedValue(profileId && { id: `auth-${profileId}` });
  getCallerProfileRow.mockResolvedValue(profileId && { id: profileId });
  return updateTribeRequests(TRIBE, "Tribe", "", REQUESTER, decision);
};

describe("updateTribeRequests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ data: true, error: null });
    insert.mockReturnValue({ values: vi.fn() });
    // Stands in for the database: rows holding every value in the where clause
    select.mockReturnValue({
      from: () => ({
        where: async (condition: SQL) => {
          const { params } = new PgDialect().sqlToQuery(condition);
          return memberships.filter((row) =>
            params.every((param) =>
              (Object.values(row) as unknown[]).includes(param),
            ),
          );
        },
      }),
    });
  });

  it.each(["accept", "reject"])("lets a SuperAdmin %s", async (decision) => {
    expect(await decideAs(SUPER_ADMIN, decision)).toMatchObject({
      success: true,
    });
    expect(rpc).toHaveBeenCalledWith("approve_join_request", {
      p_req_id: REQUESTER,
      p_group_id: TRIBE,
      p_decision: decision,
    });
  });

  it.each([
    ["an Admin", ADMIN],
    ["a Member", MEMBER],
    ["another tribe's SuperAdmin", OUTSIDER],
    ["a logged-out visitor", null],
  ])("refuses %s", async (_who, profileId) => {
    expect(await decideAs(profileId, "accept")).toEqual({
      success: false,
      message: "Unauthorized",
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });
});
