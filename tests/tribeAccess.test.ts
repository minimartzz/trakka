import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupTable } from "@/db/schema/group";

const { getCallerProfileRow, select } = vi.hoisted(() => ({
  getCallerProfileRow: vi.fn(),
  select: vi.fn(),
}));
vi.mock("@/utils/fetchServerUser", () => ({ getCallerProfileRow }));
vi.mock("@/utils/supabase/server", () => ({ getAuthUser: vi.fn() }));
vi.mock("@/utils/db", () => ({ db: { select } }));

import { canViewTribe } from "@/utils/tribeAccess";

const PUBLIC_TRIBE = "11111111-1111-4111-8111-111111111111";
const PRIVATE_TRIBE = "22222222-2222-4222-8222-222222222222";
const OTHER_PRIVATE_TRIBE = "33333333-3333-4333-8333-333333333333";
const MISSING_TRIBE = "44444444-4444-4444-8444-444444444444";
// Distinct from role ids, so the where clause can only match on profileId
const MEMBER = 101;
const OUTSIDER = 102;

const tribes = [
  { id: PUBLIC_TRIBE, isPublic: true },
  { id: PRIVATE_TRIBE, isPublic: false },
  { id: OTHER_PRIVATE_TRIBE, isPublic: false },
];
const memberships = [
  { groupId: PUBLIC_TRIBE, profileId: MEMBER, roleId: 3 },
  { groupId: PRIVATE_TRIBE, profileId: MEMBER, roleId: 3 },
  { groupId: OTHER_PRIVATE_TRIBE, profileId: OUTSIDER, roleId: 1 },
];

describe("canViewTribe", () => {
  beforeEach(() => {
    // Stands in for the database: rows holding every value in the where clause
    select.mockReturnValue({
      from: (table: unknown) => ({
        where: async (condition: SQL) => {
          const { params } = new PgDialect().sqlToQuery(condition);
          const rows: object[] = table === groupTable ? tribes : memberships;
          return rows.filter((row) =>
            params.every((param) => Object.values(row).includes(param)),
          );
        },
      }),
    });
  });

  const viewAs = (profileId: number | null, tribeId: string) => {
    getCallerProfileRow.mockResolvedValue(profileId && { id: profileId });
    return canViewTribe(tribeId);
  };

  it("shows a public tribe to everyone", async () => {
    expect(await viewAs(null, PUBLIC_TRIBE)).toBe(true);
    expect(await viewAs(OUTSIDER, PUBLIC_TRIBE)).toBe(true);
    expect(await viewAs(MEMBER, PUBLIC_TRIBE)).toBe(true);
  });

  it("shows a private tribe to its members", async () => {
    expect(await viewAs(MEMBER, PRIVATE_TRIBE)).toBe(true);
  });

  it("hides a private tribe from logged-out visitors", async () => {
    expect(await viewAs(null, PRIVATE_TRIBE)).toBe(false);
  });

  it("hides a private tribe from members of other tribes", async () => {
    expect(await viewAs(OUTSIDER, PRIVATE_TRIBE)).toBe(false);
    expect(await viewAs(MEMBER, OTHER_PRIVATE_TRIBE)).toBe(false);
  });

  it("hides a tribe that doesn't exist", async () => {
    expect(await viewAs(null, MISSING_TRIBE)).toBe(false);
    expect(await viewAs(MEMBER, MISSING_TRIBE)).toBe(false);
  });
});
