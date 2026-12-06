// Stats for the public tribe page (/tribes/[id]). Pure: takes the tribe's
// sessions as processGameSessions returns them.
import type { GameSession, MemberElo } from "@/types/tribes";
import { isCalibrated } from "@/utils/elo";
import { sessionMode } from "@/utils/sessionPage";

export interface TribePageMember {
  profileId: number;
  username: string;
  image: string;
  isAnonymous: boolean;
  isPublic: boolean;
  roleId: number;
}

// Date played, then when it was logged, newest first
export const newestFirst = (sessions: GameSession[]): GameSession[] =>
  [...sessions].sort(
    (a, b) =>
      b.datePlayed.localeCompare(a.datePlayed) ||
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

// Every game the tribe has played, for the Game Mix bubbles: how often, and
// with how many players on average. Most played first.
export function gameMix(sessions: GameSession[]) {
  const games = new Map<
    number,
    {
      title: string;
      image: string | null;
      weight: number | null;
      plays: number;
      seats: number;
    }
  >();
  for (const s of newestFirst(sessions)) {
    const game = games.get(s.gameId) ?? {
      title: s.gameTitle,
      image: s.thumbnail ?? s.gameImageUrl,
      weight: s.gameWeight,
      plays: 0,
      seats: 0,
    };
    game.plays++;
    game.seats += s.players.length;
    games.set(s.gameId, game);
  }

  return [...games]
    .map(([gameId, { seats, ...game }]) => ({
      gameId,
      ...game,
      // Average table size to 1dp, so the bubble sits where its label says
      players: Math.round((seats / game.plays) * 10) / 10,
    }))
    .sort((a, b) => b.plays - a.plays);
}

// Sessions per day, keyed by date played
export function sessionsPerDay(sessions: GameSession[]): Record<string, number> {
  const days: Record<string, number> = {};
  for (const s of sessions) days[s.datePlayed] = (days[s.datePlayed] ?? 0) + 1;
  return days;
}

// The game with the most plays. Walking newest first means the first game to
// reach the top count is the one played most recently.
export function favouriteGame(sessions: GameSession[]) {
  const games = new Map<number, { latest: GameSession; plays: number }>();
  for (const s of newestFirst(sessions)) {
    const game = games.get(s.gameId);
    if (game) game.plays++;
    else games.set(s.gameId, { latest: s, plays: 1 });
  }

  let best: { latest: GameSession; plays: number } | null = null;
  for (const game of games.values()) {
    if (!best || game.plays > best.plays) best = game;
  }
  if (!best) return null;

  const { gameTitle, gameImageUrl, thumbnail } = best.latest;
  return { gameTitle, image: gameImageUrl ?? thumbnail, plays: best.plays };
}

// Each member's highest current Elo among the games they've played in this
// tribe, highest first. An Elo tie goes to the game played most recently.
// Elo is a personal stat, so private profiles are left out.
export function memberHighlights(
  members: TribePageMember[],
  elos: Pick<MemberElo, "profileId" | "gameId" | "elo" | "sessionsPlayed">[],
  sessions: GameSession[],
) {
  const ordered = newestFirst(sessions);

  return members
    .filter((m) => !m.isAnonymous && m.isPublic)
    .flatMap((m) => {
      const eloByGame = new Map(
        elos.filter((e) => e.profileId === m.profileId).map((e) => [e.gameId, e]),
      );

      let best: { session: GameSession; elo: number; sessionsPlayed: number } | null =
        null;
      for (const s of ordered) {
        const current = eloByGame.get(s.gameId);
        if (!current || !s.players.some((p) => p.profileId === m.profileId)) continue;
        if (!best || current.elo > best.elo) best = { ...current, session: s };
      }
      if (!best) return [];

      const { session, elo, sessionsPlayed } = best;
      return [
        {
          username: m.username,
          gameTitle: session.gameTitle,
          image: session.gameImageUrl ?? session.thumbnail,
          elo: Math.round(elo),
          calibrating: !isCalibrated(sessionsPlayed),
        },
      ];
    })
    .sort((a, b) => b.elo - a.elo || a.username.localeCompare(b.username));
}

// Everyone who shares the highest value. Nobody holds an award on zero.
function holdersOf(
  members: TribePageMember[],
  valueOf: (member: TribePageMember) => number,
): TribePageMember[] {
  const values = members.map(valueOf);
  const top = Math.max(0, ...values);
  return top === 0 ? [] : members.filter((_, i) => values[i] === top);
}

// All-time awards within this tribe, held by its members. Anonymous players
// can't hold one, but their results still count (a beaten opponent's Elo).
export function hallOfFame(sessions: GameSession[], members: TribePageMember[]) {
  const people = members
    .filter((m) => !m.isAnonymous)
    .sort((a, b) => a.username.localeCompare(b.username));
  const rowOf = (session: GameSession, member: TribePageMember) =>
    session.players.find((p) => p.profileId === member.profileId);

  const competitive = newestFirst(sessions).filter((s) => {
    const mode = sessionMode({ ...s, numPlayers: s.players.length });
    return mode === "rated" || mode === "unrated";
  });

  return {
    champ: holdersOf(
      people,
      (m) => competitive.filter((s) => rowOf(s, m)?.isWinner).length,
    ),
    ironStreak: holdersOf(people, (m) => {
      let longest = 0;
      let run = 0;
      for (const s of competitive) {
        const row = rowOf(s, m);
        if (!row) continue;
        run = row.isWinner ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      return longest;
    }),
    giantSlayer: holdersOf(people, (m) =>
      Math.max(
        0,
        ...competitive.flatMap((s) => {
          const row = rowOf(s, m);
          // Elo is only set on Rated Sessions
          if (!row?.isWinner || row.eloBefore === null) return [];
          const { eloBefore, position } = row;
          return s.players
            .filter((p) => p.position > position && p.eloBefore !== null)
            .map((p) => p.eloBefore! - eloBefore);
        }),
      ),
    ),
    regular: holdersOf(
      people,
      (m) => sessions.filter((s) => rowOf(s, m)).length,
    ),
  };
}
