import { describe, expect, it } from "vitest";
import {
  favouriteGame,
  gameMix,
  hallOfFame,
  memberHighlights,
  type TribePageMember,
} from "@/utils/tribePage";
import type { GameSession } from "@/types/tribes";

type Player = GameSession["players"][number];
let nextId = 0;

const player = (profileId: number, over: Partial<Player> = {}): Player => ({
  profileId,
  username: `p${profileId}`,
  firstName: "P",
  lastName: String(profileId),
  image: null,
  isAnonymous: false,
  isWinner: false,
  isTie: false,
  position: 2,
  score: null,
  victoryPoints: null,
  winContrib: null,
  eloBefore: null,
  eloAfter: null,
  eloSessionsBefore: null,
  ...over,
});
const winner = (profileId: number, over: Partial<Player> = {}) =>
  player(profileId, { isWinner: true, position: 1, ...over });

const session = (over: Partial<GameSession> = {}): GameSession => ({
  sessionId: `s${++nextId}`,
  datePlayed: "2026-10-01",
  createdAt: "2026-10-01T20:00:00.000Z",
  gameId: 10,
  gameTitle: "Wingspan",
  gameImageUrl: null,
  thumbnail: null,
  playingTime: 60,
  gameWeight: 2.4,
  coop: false,
  isVp: true,
  players: [winner(1), player(2)],
  ...over,
});

const member = (
  profileId: number,
  over: Partial<TribePageMember> = {},
): TribePageMember => ({
  profileId,
  username: `p${profileId}`,
  image: "",
  isAnonymous: false,
  isPublic: true,
  roleId: 3,
  ...over,
});

const elo = (profileId: number, gameId: number, value: number, plays = 10) => ({
  profileId,
  gameId,
  elo: value,
  sessionsPlayed: plays,
});

describe("favouriteGame", () => {
  it("is the game with the most plays", () => {
    const sessions = [
      session({ gameId: 10, datePlayed: "2026-10-01" }),
      session({ gameId: 10, datePlayed: "2026-10-02" }),
      session({ gameId: 20, gameTitle: "Azul", datePlayed: "2026-10-09" }),
    ];
    expect(favouriteGame(sessions)).toMatchObject({
      gameTitle: "Wingspan",
      plays: 2,
    });
  });

  it("gives a tie to the game played most recently", () => {
    const sessions = [
      session({ gameId: 20, gameTitle: "Azul", datePlayed: "2026-10-09" }),
      session({ gameId: 10, datePlayed: "2026-10-01" }),
    ];
    expect(favouriteGame(sessions)?.gameTitle).toBe("Azul");
    expect(favouriteGame([...sessions].reverse())?.gameTitle).toBe("Azul");
  });

  it("uses when the session was logged for a tie on the same day", () => {
    const sessions = [
      session({ gameId: 10, createdAt: "2026-10-01T20:00:00.000Z" }),
      session({
        gameId: 20,
        gameTitle: "Azul",
        createdAt: "2026-10-01T22:00:00.000Z",
      }),
    ];
    expect(favouriteGame(sessions)?.gameTitle).toBe("Azul");
  });

  it("is null without sessions", () => {
    expect(favouriteGame([])).toBeNull();
  });
});

describe("gameMix", () => {
  it("rounds typical players to 1dp", () => {
    const seats = (n: number) => Array.from({ length: n }, (_, i) => player(i + 1));
    const [game] = gameMix([4, 3, 4, 2].map((n) => session({ players: seats(n) })));
    expect(game.players).toBe(3.3);
  });
});

describe("memberHighlights", () => {
  const sessions = [
    session({ gameId: 10, players: [player(1), player(2), player(3)] }),
    session({
      gameId: 20,
      gameTitle: "Azul",
      datePlayed: "2026-10-05",
      players: [player(1)],
    }),
  ];

  it("orders members by their highest Elo", () => {
    const highlights = memberHighlights(
      [member(1), member(2)],
      [elo(1, 10, 120), elo(1, 20, 180.4), elo(2, 10, 240)],
      sessions,
    );
    expect(highlights).toMatchObject([
      { username: "p2", gameTitle: "Wingspan", elo: 240, calibrating: false },
      { username: "p1", gameTitle: "Azul", elo: 180, calibrating: false },
    ]);
  });

  it("picks the highest Elo even when it's still calibrating", () => {
    expect(
      memberHighlights(
        [member(1)],
        [elo(1, 10, 120), elo(1, 20, 180, 9)],
        sessions,
      ),
    ).toMatchObject([{ gameTitle: "Azul", elo: 180, calibrating: true }]);
  });

  it("only counts games the member played in this tribe", () => {
    // p2 has only played Wingspan here; Azul and game 99 are from elsewhere
    expect(
      memberHighlights(
        [member(2)],
        [elo(2, 10, 120), elo(2, 20, 400), elo(2, 99, 500)],
        sessions,
      ),
    ).toMatchObject([{ gameTitle: "Wingspan", elo: 120 }]);
  });

  it("gives equal Elos to the game played most recently", () => {
    expect(
      memberHighlights([member(1)], [elo(1, 10, 150), elo(1, 20, 150)], sessions),
    ).toMatchObject([{ gameTitle: "Azul" }]);
  });

  it("orders members with equal Elos by username", () => {
    const highlights = memberHighlights(
      [member(1, { username: "zed" }), member(2, { username: "amy" })],
      [elo(1, 10, 150), elo(2, 10, 150)],
      sessions,
    );
    expect(highlights.map((h) => h.username)).toEqual(["amy", "zed"]);
  });

  it("leaves out anonymous, private and Elo-less members, and non-members", () => {
    expect(
      memberHighlights(
        [
          member(1, { isAnonymous: true }),
          member(2, { isPublic: false }),
          member(3),
        ],
        [elo(1, 10, 300), elo(2, 10, 200), elo(4, 10, 500)],
        [...sessions, session({ players: [player(4)] })],
      ),
    ).toEqual([]);
  });
});

describe("hallOfFame", () => {
  const members = [member(1), member(2), member(3)];
  const holders = (
    award: keyof ReturnType<typeof hallOfFame>,
    sessions: GameSession[],
    people = members,
  ) => hallOfFame(sessions, people)[award].map((m) => m.username);

  describe("The Champ", () => {
    it("has the most wins", () => {
      const sessions = [
        session({ players: [winner(1), player(2)] }),
        session({ players: [winner(1), player(2)] }),
        session({ players: [winner(2), player(1)] }),
      ];
      expect(holders("champ", sessions)).toEqual(["p1"]);
    });

    it("counts a tie for 1st as a win, and shares the award", () => {
      const sessions = [
        session({
          players: [
            winner(1, { isTie: true }),
            winner(2, { isTie: true }),
            player(3, { position: 3 }),
          ],
        }),
      ];
      expect(holders("champ", sessions)).toEqual(["p1", "p2"]);
    });

    it("counts unrated wins, but not coop or solo ones", () => {
      const sessions = [
        session({ isVp: false, players: [winner(1), player(2)] }),
        session({ coop: true, players: [winner(2), winner(3)] }),
        session({ coop: true, players: [winner(2), winner(3)] }),
        session({ players: [winner(3)] }),
        session({ players: [winner(3)] }),
      ];
      expect(holders("champ", sessions)).toEqual(["p1"]);
    });

    it("is never an anonymous player or a non-member", () => {
      const sessions = [
        session({ players: [winner(1), player(2)] }),
        session({ players: [winner(9), player(1)] }),
        session({ players: [winner(9), player(1)] }),
        session({ players: [winner(2), player(1)] }),
      ];
      expect(
        holders("champ", sessions, [member(1), member(2, { isAnonymous: true })]),
      ).toEqual(["p1"]);
    });

    it("can be a member with a private profile", () => {
      expect(
        holders("champ", [session()], [member(1, { isPublic: false })]),
      ).toEqual(["p1"]);
    });

    it("is empty when no one has won", () => {
      expect(holders("champ", [session({ coop: true })])).toEqual([]);
    });
  });

  describe("The Regular", () => {
    it("has played the most sessions, coop and solo included", () => {
      const sessions = [
        session({ players: [winner(1), player(2)] }),
        session({ coop: true, players: [player(2), player(3)] }),
        session({ players: [player(2)] }),
      ];
      expect(holders("regular", sessions)).toEqual(["p2"]);
    });

    it("is shared on equal sessions", () => {
      expect(holders("regular", [session()])).toEqual(["p1", "p2"]);
    });
  });

  describe("The Iron Streak", () => {
    // One session a day, in order: who won among p1, p2 and p3
    const daily = (winners: number[]) =>
      winners.map((w, i) =>
        session({
          datePlayed: `2026-10-${String(i + 1).padStart(2, "0")}`,
          players: [1, 2, 3].map((id) => (id === w ? winner(id) : player(id))),
        }),
      );

    it("is the longest run of consecutive wins, not the most wins", () => {
      // p1 wins 4 but never more than 2 in a row; p2 wins 3 in a row
      expect(holders("ironStreak", daily([1, 1, 2, 2, 2, 1, 1]))).toEqual(["p2"]);
    });

    it("goes by the date played, not the order given", () => {
      const days = daily([1, 1, 1, 2, 2]);
      const shuffled = [days[3], days[0], days[4], days[2], days[1]];
      expect(holders("ironStreak", shuffled)).toEqual(["p1"]);
    });

    it("isn't broken by sessions the player missed, or by coop and solo losses", () => {
      const on = (day: number, over: Partial<GameSession>) =>
        session({ datePlayed: `2026-10-0${day}`, ...over });
      const sessions = [
        on(1, { players: [winner(1), player(3)] }),
        on(2, { players: [winner(2), player(3)] }),
        on(3, { coop: true, players: [player(1), player(2)] }),
        on(4, { players: [player(1)] }),
        on(5, { players: [winner(1), player(3)] }),
      ];
      expect(holders("ironStreak", sessions)).toEqual(["p1"]);
    });

    it("is shared on equal streaks", () => {
      expect(holders("ironStreak", daily([1, 1, 2, 2, 3]))).toEqual(["p1", "p2"]);
    });
  });

  describe("The Giant Slayer", () => {
    it("won over the opponent with the biggest Elo lead at the time", () => {
      const sessions = [
        // p2 beats a 300, but from 250: a gap of 50
        session({
          players: [
            winner(2, { eloBefore: 250 }),
            player(3, { eloBefore: 300 }),
          ],
        }),
        // p1 beats a 200 from 80: a gap of 120
        session({
          players: [
            winner(1, { eloBefore: 80 }),
            player(3, { eloBefore: 200 }),
            player(2, { eloBefore: 90, position: 3 }),
          ],
        }),
      ];
      expect(holders("giantSlayer", sessions)).toEqual(["p1"]);
    });

    it("counts anonymous and non-member opponents", () => {
      const sessions = [
        session({
          players: [
            winner(1, { eloBefore: 0 }),
            player(9, { eloBefore: 200, isAnonymous: true }),
          ],
        }),
        session({
          players: [winner(2, { eloBefore: 0 }), player(1, { eloBefore: 50 })],
        }),
      ];
      expect(holders("giantSlayer", sessions)).toEqual(["p1"]);
    });

    it("ignores a tied opponent and a teammate, who share the win", () => {
      const sessions = [
        session({
          players: [
            winner(1, { eloBefore: 0, isTie: true }),
            winner(2, { eloBefore: 400, isTie: true }),
            player(3, { eloBefore: 10, position: 3 }),
          ],
        }),
        session({
          players: [winner(3, { eloBefore: 0 }), player(2, { eloBefore: 30 })],
        }),
      ];
      expect(holders("giantSlayer", sessions)).toEqual(["p3"]);
    });

    it("only counts Rated Sessions, which are the ones with Elo", () => {
      expect(holders("giantSlayer", [session({ isVp: false })])).toEqual([]);
    });

    it("is empty when every winner was the favourite", () => {
      const sessions = [
        session({
          players: [winner(1, { eloBefore: 300 }), player(2, { eloBefore: 100 })],
        }),
      ];
      expect(holders("giantSlayer", sessions)).toEqual([]);
    });

    it("is shared when the gaps are exactly equal", () => {
      const sessions = [
        session({
          players: [winner(1, { eloBefore: 0 }), player(3, { eloBefore: 100 })],
        }),
        session({
          players: [winner(2, { eloBefore: 50 }), player(3, { eloBefore: 150 })],
        }),
      ];
      expect(holders("giantSlayer", sessions)).toEqual(["p1", "p2"]);
    });
  });
});
