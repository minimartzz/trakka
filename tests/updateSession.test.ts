import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { compGameLogTable } from "@/db/schema/compGameLog";

const { getAuthUser, getCallerProfileRow, select, transaction, updateTag } =
  vi.hoisted(() => ({
    getAuthUser: vi.fn(),
    getCallerProfileRow: vi.fn(),
    select: vi.fn(),
    transaction: vi.fn(),
    updateTag: vi.fn(),
  }));
vi.mock("next/cache", () => ({ updateTag }));
vi.mock("@/utils/fetchServerUser", () => ({ getCallerProfileRow }));
vi.mock("@/utils/supabase/server", () => ({ getAuthUser }));
vi.mock("@/utils/eloReplay", () => ({
  invalidateEloCaches: vi.fn(),
  lockGamesForElo: vi.fn(),
  replayGameElo: vi.fn(),
}));
vi.mock("@/utils/db", () => ({ db: { select, transaction } }));

import { updateSession } from "@/app/(generic)/session/edit/[sessionId]/action";

const TRIBE = "11111111-1111-4111-8111-111111111111";
const OTHER_TRIBE = "22222222-2222-4222-8222-222222222222";
const SESSION = "session-of-tribe";
const ADMIN = 102;
const MEMBER = 103;
const OUTSIDER = 104;
const ADMIN_OF_BOTH = 105;

const sessions = [{ sessionId: SESSION, groupId: TRIBE }];
const memberships = [
  { groupId: TRIBE, profileId: ADMIN, roleId: 2 },
  { groupId: TRIBE, profileId: MEMBER, roleId: 3 },
  { groupId: OTHER_TRIBE, profileId: OUTSIDER, roleId: 1 },
  { groupId: TRIBE, profileId: ADMIN_OF_BOTH, roleId: 2 },
  { groupId: OTHER_TRIBE, profileId: ADMIN_OF_BOTH, roleId: 2 },
];

// Stands in for the database: rows holding every value in the where clause
const from = (table: unknown) => ({
  where: async (condition: SQL) => {
    const { params } = new PgDialect().sqlToQuery(condition);
    const rows: object[] = table === compGameLogTable ? sessions : memberships;
    return rows.filter((row) =>
      params.every((param) => Object.values(row).includes(param)),
    );
  },
});

const saveAs = (
  profileId: number | null,
  groupId: string,
  rowSessionId = SESSION,
) => {
  getAuthUser.mockResolvedValue(profileId && { id: `auth-${profileId}` });
  getCallerProfileRow.mockResolvedValue(profileId && { id: profileId });
  return updateSession(
    SESSION,
    [],
    [
      {
        sessionId: rowSessionId,
        datePlayed: "2026-01-01",
        gameId: 1,
        gameTitle: "Game",
        gameWeight: "2",
        gameLength: 60,
        numPlayers: 1,
        profileId: MEMBER,
        groupId,
        isVp: false,
        isWinner: true,
        position: 1,
        highScore: false,
        quarter: 1,
        month: 1,
        year: 2026,
        createdBy: MEMBER,
        isFirstPlay: false,
      },
    ],
  );
};

describe("updateSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    select.mockReturnValue({ from });
    transaction.mockResolvedValue([]);
  });

  it("lets the tribe's Admin edit its session", async () => {
    expect(await saveAs(ADMIN, TRIBE)).toEqual({ success: true });
  });

  it("lets an Admin of both tribes move a session, refreshing both", async () => {
    expect(await saveAs(ADMIN_OF_BOTH, OTHER_TRIBE)).toEqual({ success: true });
    expect(updateTag).toHaveBeenCalledWith(`tribe:${TRIBE}`);
    expect(updateTag).toHaveBeenCalledWith(`tribe:${OTHER_TRIBE}`);
  });

  it.each([
    ["another tribe's SuperAdmin taking it over", OUTSIDER, OTHER_TRIBE],
    ["an Admin moving it to a tribe they don't run", ADMIN, OTHER_TRIBE],
    ["a Member", MEMBER, TRIBE],
    ["a logged-out visitor", null, TRIBE],
  ])("refuses %s", async (_who, profileId, groupId) => {
    expect(await saveAs(profileId, groupId)).toEqual({ success: false });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("only writes to the session that was checked", async () => {
    const saved: { sessionId?: string }[] = [];
    const values = (rows: { sessionId?: string }[]) => {
      saved.push(...rows.filter((row) => "gameTitle" in row));
      return { onConflictDoUpdate: vi.fn() };
    };
    transaction.mockImplementation((run) =>
      run({
        select,
        delete: () => ({ where: vi.fn() }),
        insert: () => ({ values }),
      }),
    );

    await saveAs(ADMIN, TRIBE, "someone-elses-session");
    expect(saved.map((row) => row.sessionId)).toEqual([SESSION]);
  });
});
