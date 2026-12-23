import { describe, expect, it } from "vitest";
import { wpaInPeriod } from "@/utils/dashboardProcessing";
import type { SessionDataInterface } from "@/lib/interfaces";

const row = (
  datePlayed: string,
  score: number | null,
  overrides: Partial<SessionDataInterface> = {},
) =>
  ({
    profileId: 1,
    datePlayed,
    createdAt: new Date(`${datePlayed}T12:00:00Z`),
    isVp: true,
    score,
    ...overrides,
  }) as SessionDataInterface;

// Previous period of equal length: 2026-01-01 to 2026-01-31
const range = {
  from: new Date("2026-01-31T00:00:00Z"),
  to: new Date("2026-03-02T00:00:00Z"),
};

describe("wpaInPeriod", () => {
  it("averages only the sessions in the period and the one before it", () => {
    const sessions = [
      row("2026-02-20", 0.1),
      row("2026-02-10", 0.3),
      row("2026-01-31", 0.5),
      row("2026-01-30", 0.8),
      row("2026-01-01", 0.6),
      row("2025-06-01", 5),
      row("2026-03-03", 5),
    ];

    const { wpa, previous, series } = wpaInPeriod(1, sessions, range);

    expect(wpa).toBeCloseTo(0.3);
    expect(previous).toBeCloseTo(0.7);
    expect(series.map((v) => v.toFixed(2))).toEqual(["0.50", "0.40", "0.30"]);
  });

  it("ignores other players, unrated sessions and missing scores", () => {
    const sessions = [
      row("2026-02-10", 0.4),
      row("2026-02-10", 9, { profileId: 2 }),
      row("2026-02-11", 0, { isVp: false }),
      row("2026-02-12", null),
    ];

    expect(wpaInPeriod(1, sessions, range).wpa).toBeCloseTo(0.4);
  });

  it("covers every session for all time, with nothing to compare against", () => {
    const sessions = [row("2020-01-01", 0.2), row("2026-02-10", 0.4)];

    const { wpa, previous } = wpaInPeriod(1, sessions, null);

    expect(wpa).toBeCloseTo(0.3);
    expect(previous).toBeNull();
  });

  it("has no value when nothing was played in the period", () => {
    expect(wpaInPeriod(1, [row("2020-01-01", 0.2)], range)).toEqual({
      wpa: null,
      previous: null,
      series: [],
    });
  });
});
