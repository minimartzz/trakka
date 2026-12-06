import { describe, expect, it } from "vitest";
import {
  computePositions,
  deriveTieAndWinner,
  isValidRanking,
} from "@/utils/sessionLog";

// A card in the session form: tiedWithAbove links it to the card above
const card = (
  id: string,
  tiedWithAbove = false,
  teamId: string | null = null,
) => ({
  id,
  teamId,
  tiedWithAbove,
});

describe("computePositions", () => {
  it("gives cards positions in order, sharing one across each tie group", () => {
    const cards = [
      card("a"),
      card("b", true),
      card("c"),
      card("d"),
      card("e", true),
      card("f"),
    ];

    expect(computePositions(cards).map((p) => p.position)).toEqual([
      1, 1, 3, 4, 4, 6,
    ]);
  });

  it("lets any number of cards share a place", () => {
    const cards = [
      card("a"),
      card("b"),
      card("c", true),
      card("d", true),
      card("e"),
    ];

    expect(computePositions(cards).map((p) => p.position)).toEqual([
      1, 2, 2, 2, 5,
    ]);
  });

  it("treats a team as one card, so teammates always share its position", () => {
    const cards = [
      card("a1", false, "A"),
      card("a2", false, "A"),
      card("b1", true, "B"),
      card("b2", true, "B"),
      card("c1", false, "C"),
    ];

    expect(computePositions(cards).map((p) => p.position)).toEqual([
      1, 1, 1, 1, 3,
    ]);
  });
});

// A saved session row, with whatever the client claimed for isWinner
const row = (
  position: number,
  teamId: number | null = null,
  { coop = false, isWinner = false } = {},
) => ({ position, teamId, coop, isWinner });

const derived = (rows: ReturnType<typeof row>[]) =>
  deriveTieAndWinner(rows).map((r) => [r.isTie, r.isWinner]);

describe("deriveTieAndWinner", () => {
  it("ties teams that share a place, but never teammates with each other", () => {
    const rows = [
      row(1, 1),
      row(1, 1),
      row(1, 2),
      row(1, 2),
      row(3, 3),
      row(3, 3),
    ];

    expect(derived(rows)).toEqual([
      [true, true],
      [true, true],
      [true, true],
      [true, true],
      [false, false],
      [false, false],
    ]);
  });

  it("ignores the client's winner claim in competitive sessions", () => {
    const rows = [row(1), row(2, null, { isWinner: true })];

    expect(derived(rows)).toEqual([
      [false, true],
      [false, false],
    ]);
  });

  it("keeps the recorded Won/Lost for coop and solo, which are never tied", () => {
    const coopLoss = [
      row(1, null, { coop: true }),
      row(1, null, { coop: true }),
    ];
    const soloWin = [row(1, null, { isWinner: true })];
    const soloLoss = [row(1)];

    expect(derived(coopLoss)).toEqual([
      [false, false],
      [false, false],
    ]);
    expect(derived(soloWin)).toEqual([[false, true]]);
    expect(derived(soloLoss)).toEqual([[false, false]]);
  });
});

describe("isValidRanking", () => {
  it("accepts competition rankings, teams counted once", () => {
    expect(
      isValidRanking([row(1), row(1), row(3), row(4), row(4), row(6)]),
    ).toBe(true);
    expect(isValidRanking([row(1, 1), row(1, 1), row(2, 2), row(2, 2)])).toBe(
      true,
    );
    expect(
      isValidRanking([
        row(1, null, { coop: true }),
        row(1, null, { coop: true }),
      ]),
    ).toBe(true);
  });

  it("rejects places that skip, don't start at 1, split a team, or rank a coop", () => {
    expect(isValidRanking([row(1), row(3), row(3)])).toBe(false);
    expect(isValidRanking([row(2), row(2)])).toBe(false);
    expect(isValidRanking([row(1), row(1), row(2)])).toBe(false);
    expect(isValidRanking([row(1, 1), row(2, 1)])).toBe(false);
    expect(
      isValidRanking([
        row(1, null, { coop: true }),
        row(2, null, { coop: true }),
      ]),
    ).toBe(false);
  });
});
