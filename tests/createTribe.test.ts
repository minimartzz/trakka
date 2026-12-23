import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupTable } from "@/db/schema/group";

const { getCallerProfileRow, insert } = vi.hoisted(() => ({
  getCallerProfileRow: vi.fn(),
  insert: vi.fn(),
}));
vi.mock("@/utils/fetchServerUser", () => ({ getCallerProfileRow }));
vi.mock("@/utils/db", () => ({
  db: { transaction: (run: (tx: unknown) => unknown) => run({ insert }) },
}));

import { createTribe } from "@/components/actions/newGroup";

const NEW_TRIBE = "11111111-1111-4111-8111-111111111111";
const OTHER_TRIBE = "22222222-2222-4222-8222-222222222222";
const CALLER = 101;
const FRIEND = 102;

const tribe = {
  id: NEW_TRIBE,
  name: "New tribe",
  description: "",
  image: "tribe.webp",
  dateCreated: "2026-01-01",
};
const creator = { profileId: CALLER, roleId: 1 };

describe("createTribe", () => {
  let saved: { tribe?: object; members?: object[] };

  beforeEach(() => {
    vi.clearAllMocks();
    saved = {};
    getCallerProfileRow.mockResolvedValue({ id: CALLER });
    insert.mockImplementation((table: unknown) => ({
      values: (rows: object | object[]) => {
        if (table === groupTable) saved.tribe = rows;
        else saved.members = rows as object[];
        return { returning: async () => [rows].flat() };
      },
    }));
  });

  it("creates the tribe with its members", async () => {
    const friend = { profileId: FRIEND, roleId: 3 };
    expect(await createTribe(tribe, [creator, friend])).toEqual({
      success: true,
    });
    expect(saved.tribe).toMatchObject({ id: NEW_TRIBE, createdBy: CALLER });
    expect(saved.members).toEqual([
      { ...creator, groupId: NEW_TRIBE },
      { ...friend, groupId: NEW_TRIBE },
    ]);
  });

  it("ignores another tribe's id on a member row", async () => {
    const forged = { ...creator, groupId: OTHER_TRIBE };
    await createTribe(tribe, [forged]);
    expect(saved.members).toEqual([{ ...creator, groupId: NEW_TRIBE }]);
  });

  it("ignores a forged creator", async () => {
    const forged = { ...tribe, createdBy: FRIEND };
    await createTribe(forged, [creator]);
    expect(saved.tribe).toMatchObject({ createdBy: CALLER });
  });

  it.each([
    ["a logged-out visitor", null, [creator]],
    ["a caller who isn't in the tribe", CALLER, [{ profileId: FRIEND, roleId: 1 }]],
    ["a caller who isn't a SuperAdmin", CALLER, [{ profileId: CALLER, roleId: 3 }]],
    ["an unknown role", CALLER, [creator, { profileId: FRIEND, roleId: 0 }]],
  ])("refuses %s", async (_who, callerId, members) => {
    getCallerProfileRow.mockResolvedValue(callerId && { id: callerId });
    expect(await createTribe(tribe, members)).toEqual({ success: false });
    expect(insert).not.toHaveBeenCalled();
  });
});
