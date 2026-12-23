import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAuthUser, getCallerProfileRow, select, transaction } = vi.hoisted(
  () => ({
    getAuthUser: vi.fn(),
    getCallerProfileRow: vi.fn(),
    select: vi.fn(),
    transaction: vi.fn(),
  }),
);
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("@/utils/fetchServerUser", () => ({ getCallerProfileRow }));
vi.mock("@/utils/supabase/server", () => ({ getAuthUser }));
vi.mock("@/utils/eloReplay", () => ({
  invalidateEloCaches: vi.fn(),
  lockGamesForElo: vi.fn(),
}));
vi.mock("@/utils/db", () => ({ db: { select, transaction } }));

import {
  type SessionLogInput,
  submitNewSession,
} from "@/app/(generic)/session/create/action";

const TRIBE = "11111111-1111-4111-8111-111111111111";
const OTHER_TRIBE = "22222222-2222-4222-8222-222222222222";
const SUPER_ADMIN = 101;
const ADMIN = 102;
const MEMBER = 103;
const OUTSIDER = 104;

const memberships = [
  { groupId: TRIBE, profileId: SUPER_ADMIN, roleId: 1 },
  { groupId: TRIBE, profileId: ADMIN, roleId: 2 },
  { groupId: TRIBE, profileId: MEMBER, roleId: 3 },
  { groupId: OTHER_TRIBE, profileId: OUTSIDER, roleId: 1 },
];

const row = (groupId: string, position: number): SessionLogInput => ({
  sessionId: "s1",
  datePlayed: "2026-01-01",
  gameId: 1,
  gameTitle: "Game",
  gameWeight: "2",
  gameLength: 60,
  numPlayers: 2,
  profileId: MEMBER,
  groupId,
  isVp: true,
  isWinner: position === 1,
  position,
  highScore: false,
  quarter: 1,
  month: 1,
  year: 2026,
  createdBy: MEMBER,
  isFirstPlay: false,
});

const submitAs = (profileId: number | null, secondRowTribe = TRIBE) => {
  getAuthUser.mockResolvedValue(profileId && { id: `auth-${profileId}` });
  getCallerProfileRow.mockResolvedValue(profileId && { id: profileId });
  return submitNewSession([row(TRIBE, 1), row(secondRowTribe, 2)]);
};

describe("submitNewSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transaction.mockResolvedValue({ profileIds: [], eloAffected: null });
    // Stands in for the database: rows holding every value in the where clause
    select.mockReturnValue({
      from: () => ({
        where: async (condition: SQL) => {
          const { params } = new PgDialect().sqlToQuery(condition);
          return memberships.filter((m) =>
            params.every((param) =>
              (Object.values(m) as unknown[]).includes(param),
            ),
          );
        },
      }),
    });
  });

  it.each([
    ["a SuperAdmin", SUPER_ADMIN],
    ["an Admin", ADMIN],
  ])("lets %s record a session", async (_who, profileId) => {
    expect(await submitAs(profileId)).toEqual({ success: true });
    expect(transaction).toHaveBeenCalledOnce();
  });

  it.each([
    ["a Member", MEMBER],
    ["another tribe's SuperAdmin", OUTSIDER],
    ["a logged-out visitor", null],
  ])("refuses %s", async (_who, profileId) => {
    expect(await submitAs(profileId)).toEqual({ success: false });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("refuses rows for a tribe the caller doesn't run", async () => {
    expect(await submitAs(ADMIN, OTHER_TRIBE)).toEqual({ success: false });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("refuses rows for more than one session", async () => {
    await submitAs(ADMIN);
    transaction.mockClear();
    const rows = [row(TRIBE, 1), { ...row(TRIBE, 2), sessionId: "s2" }];
    expect(await submitNewSession(rows)).toEqual({ success: false });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("refuses to add rows to a session that already exists", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const insert = vi.fn();
    const limit = async () => [{ id: 1 }];
    transaction.mockImplementation((run) =>
      run({
        insert,
        select: () => ({ from: () => ({ where: () => ({ limit }) }) }),
      }),
    );
    expect(await submitAs(ADMIN)).toEqual({ success: false });
    expect(insert).not.toHaveBeenCalled();
  });
});
