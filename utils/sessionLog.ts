// Functions for session statistics for competitive and cooperative games
// Competitive Functions
// Inputs: date_played, game_id (from bgg), num_players, profile_id, is_vp, victory_points, is_winner
import { v4 as uuidv4 } from "uuid";

export const generateSessionId = (): string => {
  const uuid = uuidv4();
  return uuid.replace(/-/g, "").substring(0, 12);
};

export const getWinContrib = (
  numPlayers: number,
  isWinner: boolean,
): number => {
  return isWinner ? numPlayers * 50 : 0;
};

export const getScore = (
  position: number,
  numPlayers: number,
  gameLength: number,
  gameWeight: number,
): number => {
  return Number(
    (
      (1 / position ** 2) *
      numPlayers ** (1 / 3) *
      gameLength ** (1 / 4) *
      gameWeight ** (1 / 4)
    ).toFixed(5),
  );
};

export const getFirstPlay = async (gameId: string, profileId: number) => {
  try {
    const response = await fetch("/api/check/firstplay", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ gameId, profileId }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to check high score");
    }
    return data.isFirstPlay;
  } catch (error) {
    console.error(error);
  }
};

// TODO: This function needs reworking
// CONSIDER: How to update the latest highscore if there is another highscore that exists
// Maybe change it to true, sort by date played and take the first instance
// Also global and group high score?
export const getHighScore = async (
  gameId: string,
  score: number,
): Promise<boolean | undefined> => {
  try {
    const response = await fetch("/api/check/highscore", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ gameId, score }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to check high score");
    }
    return data;
  } catch (error) {
    console.error(error);
  }
};

export const getDateInfo = (
  datePlayed: Date,
): { quarter: number; month: number; year: number } => {
  return {
    quarter: Math.floor((datePlayed.getMonth() + 3) / 3),
    month: datePlayed.getMonth(),
    year: datePlayed.getFullYear(),
  };
};

// A card in the session form. In team mode teammates share a teamId and carry
// the same tiedWithAbove; otherwise each player is a team of one.
interface RankablePlayer {
  id: string;
  teamId?: string | null;
  // Tied with the card above (see Tied in CONTEXT.md)
  tiedWithAbove: boolean;
}

// Card order is finishing order. A card tied with the one above shares its
// position; otherwise it takes 1 + the number of cards ahead (1, 1, 3, ...).
export const computePositions = <T extends RankablePlayer>(
  players: T[],
): (T & { position: number })[] => {
  // Group by team, preserving first-appearance order. A regular row (no teamId)
  // keys on its unique id, making it a team of one.
  const order: string[] = [];
  const teams = new Map<string, T[]>();
  for (const player of players) {
    const key = player.teamId ?? player.id;
    if (!teams.has(key)) {
      teams.set(key, []);
      order.push(key);
    }
    teams.get(key)!.push(player);
  }

  const teamPositions = new Map<string, number>();
  let position = 0;
  order.forEach((key, idx) => {
    const tied = idx > 0 && teams.get(key)![0].tiedWithAbove;
    position = tied ? position : idx + 1;
    teamPositions.set(key, position);
  });

  return players.map((player) => ({
    ...player,
    position: teamPositions.get(player.teamId ?? player.id)!,
  }));
};

// A saved session row. Teammates share a teamId; otherwise each row is its own
// side. isWinner is only trusted where position can't decide it (coop, solo).
export interface PositionedRow {
  position: number;
  teamId?: number | null;
  coop?: boolean;
  isWinner: boolean;
}

const sideKey = (row: PositionedRow, idx: number) =>
  row.teamId != null ? `t${row.teamId}` : `r${idx}`;

// Derives isTie and isWinner from position (see Tied and Winner in CONTEXT.md)
export const deriveTieAndWinner = <T extends PositionedRow>(
  rows: T[],
): (T & { isTie: boolean; isWinner: boolean })[] => {
  // Distinct sides holding each position
  const sidesAt = new Map<number, Set<string>>();
  rows.forEach((row, idx) => {
    const sides = sidesAt.get(row.position) ?? new Set<string>();
    sides.add(sideKey(row, idx));
    sidesAt.set(row.position, sides);
  });

  const manualWinner = rows.length === 1 || rows.some((r) => r.coop);
  return rows.map((row) => ({
    ...row,
    isTie: !row.coop && sidesAt.get(row.position)!.size > 1,
    isWinner: manualWinner ? row.isWinner : row.position === 1,
  }));
};

// A session's positions form a competition ranking: every side (team or
// player) sits at 1 + the number of sides ahead of it, teammates share one
// position, and a coop session is all 1s.
export const isValidRanking = (rows: PositionedRow[]): boolean => {
  const sides = new Map<string, number>();
  for (const [idx, row] of rows.entries()) {
    const key = sideKey(row, idx);
    if (sides.has(key) && sides.get(key) !== row.position) return false;
    sides.set(key, row.position);
  }
  const positions = [...sides.values()];
  if (rows.some((r) => r.coop)) return positions.every((p) => p === 1);
  return positions.every(
    (p) => p === 1 + positions.filter((q) => q < p).length,
  );
};

// Server side of a session write: rejects an invalid ranking, then derives
// isTie, isWinner and winContrib from position, whatever the client sent.
export const validateAndDeriveRows = <
  T extends PositionedRow & { numPlayers: number },
>(
  rows: T[],
) =>
  isValidRanking(rows)
    ? deriveTieAndWinner(rows).map((row) => ({
        ...row,
        winContrib: getWinContrib(row.numPlayers, row.isWinner),
      }))
    : null;
