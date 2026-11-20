import {
  FilteredCounts,
  GroupedSession,
  SessionDataInterface,
  SessionExpansion,
  SessionPlayer,
} from "@/lib/interfaces";

export const filterSessionData = (
  userId: number,
  data: SessionDataInterface[],
  expansionsBySession: Record<string, SessionExpansion[]> = {},
): GroupedSession[] => {
  const sessionMap = new Map<string, GroupedSession>();

  // Group records into sessions
  data.forEach((record) => {
    if (!sessionMap.has(record.sessionId)) {
      sessionMap.set(record.sessionId, {
        sessionId: record.sessionId,
        datePlayed: record.datePlayed,
        gameTitle: record.gameTitle,
        gameId: record.gameId,
        gameImage: record.gameImage,
        gameImageFull: record.gameImageFull,
        gameWeight: record.gameWeight,
        playingTime: record.playingTime,
        createdAt: new Date(record.createdAt),
        numPlayers: record.numPlayers,
        tribe: record.tribeName,
        tribeId: record.tribeId,
        tribeImage: record.tribeImage,
        players: [],
        isVp: record.isVp,
        coop: record.coop,
        isTeamGame: record.teamId !== null,
        expansions: expansionsBySession[record.sessionId] ?? [],
        isPlayer: false,
        isWinner: false,
        isTied: false,
        isLoser: false,
        isFirstPlay: record.isFirstPlay,
        isHighScore: record.isHighScore,
        rating: record.rating,
      });
    }

    const player: SessionPlayer = {
      rowId: record.rowId,
      profileId: record.profileId,
      firstName: record.firstName,
      lastName: record.lastName,
      username: record.username,
      profilePic: record.profilePic,
      isAnonymous: record.isAnonymous,
      teamId: record.teamId,
      victoryPoints: record.victoryPoints,
      position: record.position,
      isWinner: record.isWinner,
      isTie: record.isTie,
      isFirstPlay: record.isFirstPlay,
      isHighScore: record.isHighScore,
      score: record.score,
      eloBefore: record.eloBefore,
      eloAfter: record.eloAfter,
      eloSessionsBefore: record.eloSessionsBefore,
    };

    sessionMap.get(record.sessionId)!.players.push(player);
  });

  // Sort players, remove invalid sessions (players != numPlayers), user stats
  const cleanedSessions = Array.from(sessionMap.values())
    // Remove sessions where numPlayers != found players in session
    .filter((session) => {
      return session.players.length === session.numPlayers;
    })
    .map((session) => {
      // Sort players by position, using DB insertion order (rowId) as tiebreaker
      session.players.sort((a, b) =>
        a.position !== b.position
          ? a.position! - b.position!
          : a.rowId - b.rowId,
      );

      // Find the player records
      const userRecord = session.players.find(
        (player) => player.profileId === userId,
      );
      if (!userRecord) return session;

      // Find out if player is loser by comparing their position to highest position in session
      const allPosition = session.players.map((player) => player.position);
      const highestPosition = Math.max(...allPosition);

      return {
        ...session,
        isPlayer: true,
        isWinner: userRecord.isWinner,
        isTied: userRecord.isTie,
        isLoser: userRecord.position === highestPosition,
        isFirstPlay: userRecord.isFirstPlay,
        isHighScore: userRecord.isHighScore,
        rating:
          data.find(
            (e) => e.sessionId === session.sessionId && e.profileId === userId,
          )?.rating ?? null,
      };
    });

  // Sort sessions by descending order
  const sortedSessions = cleanedSessions.sort((a, b) => {
    if (b.datePlayed !== a.datePlayed) {
      return b.datePlayed.localeCompare(a.datePlayed);
    }
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  return sortedSessions;
};

export const getFilteredCounts = (data: GroupedSession[]): FilteredCounts => {
  const counts = data.reduce<FilteredCounts>(
    (acc, item) => {
      // Only sessions that a player has played in
      if (!item.isPlayer) return acc;
      if (item.isWinner) {
        acc.numWins += 1;
      } else {
        acc.numLoss += 1;
      }
      if (item.isTied) acc.numTied += 1;
      return acc;
    },
    {
      numGames: 0,
      numWins: 0,
      numLoss: 0,
      numTied: 0,
    },
  );

  counts.numGames = counts.numWins + counts.numLoss;
  return counts;
};

export interface AvailableGame {
  gameId: number;
  gameTitle: string;
  gameImage: string | null;
}

// Unique games the player has sessions for, sorted alphabetically by title.
// Keyed by gameId so distinct games sharing a title stay separate.
export const getAvailableGames = (data: GroupedSession[]): AvailableGame[] => {
  const games = new Map<number, AvailableGame>();
  data.forEach(({ gameId, gameTitle, gameImage }) => {
    if (!games.has(gameId)) {
      games.set(gameId, { gameId, gameTitle, gameImage });
    }
  });
  return [...games.values()].sort((a, b) =>
    a.gameTitle.localeCompare(b.gameTitle),
  );
};

export interface AvailableTribe {
  tribeId: string;
  tribeName: string;
}

// Unique tribes the player has sessions for, sorted alphabetically by name.
export const getAvailableTribes = (
  data: GroupedSession[],
): AvailableTribe[] => {
  const tribes = new Map<string, AvailableTribe>();
  data.forEach(({ tribeId, tribe }) => {
    if (!tribes.has(tribeId)) {
      tribes.set(tribeId, { tribeId, tribeName: tribe });
    }
  });
  return [...tribes.values()].sort((a, b) =>
    a.tribeName.localeCompare(b.tribeName),
  );
};

export const positionOrdinalSuffix = (position: number): string => {
  const suffixes = ["th", "st", "nd", "rd"];
  const remainder = position % 100;

  const ordinal =
    suffixes[(remainder - 20) % 10] || suffixes[remainder] || suffixes[0];

  return `${position}${ordinal}`;
};
