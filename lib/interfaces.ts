// Custom Interfaces
import { SelectCompGameLog } from "@/db/schema/compGameLog";
import { Database } from "@/database.types";

// For User Auth
type AuthUser = Database["auth"]["Tables"]["users"]["Row"];
type UserProfile = Database["public"]["Tables"]["profile"]["Row"];
export type User = AuthUser & UserProfile;

// For Recent Games section
// Raw player data from comp game log table
export interface SessionDataInterface {
  sessionId: string;
  datePlayed: string;
  gameTitle: string;
  gameId: number;
  gameImage: string | null;
  // Full resolution image, for large renders like the dashboard's latest session
  gameImageFull?: string | null;
  gameWeight: number | null;
  playingTime: number | null;
  createdAt: Date;
  numPlayers: number;
  rowId: number;
  tribeId: string;
  tribeName: string;
  tribeImage: string;
  profileId: number;
  firstName: string;
  lastName: string;
  username: string;
  profilePic: string;
  isAnonymous: boolean;
  isVp: boolean;
  coop: boolean;
  teamId: number | null;
  victoryPoints: number | null;
  position: number;
  isWinner: boolean;
  isTie: boolean;
  isFirstPlay: boolean;
  isHighScore: boolean;
  rating: number | null;
  score?: number | null;
  // Null when the session doesn't affect Elo
  eloBefore: number | null;
  eloAfter: number | null;
  eloSessionsBefore: number | null;
}
// NOTE: SessionDataInterface.coop / GroupedSession.coop added for the
// competitive-vs-cooperative card distinction on the recent-games page.

// Formatted player in each session
export interface SessionPlayer {
  rowId: number;
  profileId: number;
  firstName: string;
  lastName: string;
  username: string;
  profilePic: string;
  isAnonymous: boolean;
  teamId: number | null;
  victoryPoints: number | null;
  position: number;
  isWinner: boolean;
  isTie: boolean;
  isFirstPlay: boolean;
  isHighScore: boolean;
  score?: number | null;
  eloBefore: number | null;
  eloAfter: number | null;
  eloSessionsBefore: number | null;
}

// An expansion played alongside the base game in a session.
export interface SessionExpansion {
  id: number;
  name: string;
  thumbnail: string | null;
}

// Final grouped session format
export interface GroupedSession {
  sessionId: string;
  datePlayed: string;
  gameTitle: string;
  gameId: number;
  gameImage: string | null;
  gameImageFull?: string | null;
  gameWeight: number | null;
  playingTime: number | null;
  createdAt: Date;
  numPlayers: number;
  tribe: string;
  tribeId: string;
  tribeImage: string;
  players: SessionPlayer[];
  isVp: boolean;
  coop: boolean;
  isTeamGame: boolean;
  expansions: SessionExpansion[];
  // Calculated fields
  isPlayer: boolean;
  isWinner: boolean;
  isTied: boolean;
  isLoser: boolean;
  isFirstPlay: boolean;
  isHighScore: boolean;
  rating: number | null;
}

export interface FilteredCounts {
  numGames: number;
  numWins: number;
  numLoss: number;
  numTied: number;
}

// For Groups
export const Roles = {
  SuperAdmin: 1,
  Admin: 2,
  Member: 3,
};

// For Tribe Requests
export interface TribeRequest {
  id: string;
  profileId: number;
  type: string;
  data: {
    group_id: string;
    requester: {
      image: string;
      username: string;
      last_name: string;
      first_name: string;
    };
    group_name: string;
    request_id: string;
    requester_id: number;
  };
  isRead: boolean;
}

// For Anonymous-user Claim Requests (shown in the SuperAdmin Inbox alongside
// join requests). Written by requestClaim in account/claim/action.ts.
export interface ClaimRequest {
  id: string;
  profileId: number;
  type: string;
  data: {
    group_id: string;
    group_name: string;
    anon_profile_id: number;
    anon: {
      first_name: string;
      last_name: string;
      username: string;
    };
    claimer_id: number;
    claimer: {
      first_name: string;
      last_name: string;
      username: string;
      image: string;
    };
  };
  isRead: boolean;
}
