# Trakka

Trakka tracks board game sessions played within Tribes and turns them into player statistics and skill measures.

## Language

### Skill measures

**Elo**:
A player's skill number for one specific game, shared across every Tribe they play in. Every player starts each game at 0. While below 100, a player can't lose Elo. Once a player reaches 100, they can never drop below it.
_Avoid_: rating, game rating, skill rating

**Calibration**:
A player's first 10 Rated Sessions of a game, also called the Calibration period. Elo moves fastest here, and slows a little with each session. Their Elo is always shown, with an asterisk.
_Avoid_: provisional, placement, hidden

**Calibrated**:
A player who has played 10 or more Rated Sessions of a game, whatever their Elo.

**Elo Change**:
How far one Rated Session moved a player's Elo. It belongs to that session.
_Avoid_: delta, gain

**Matchup**:
A head-to-head comparison between two players, or two teams, within one Rated Session. A player's Elo Change for a session is the sum of all their Matchups, scaled by K.
_Avoid_: duel, pairing

**Elo King**:
The Tribe badge held by the member with the highest Calibrated Elo in any single game.
_Avoid_: ELO King (old WPA-based meaning)

**WPA**:
The existing complexity-weighted per-session score, totalled per Tribe. It is separate from Elo.
_Avoid_: Elo, score

### Sessions

**Rated Session**:
A competitive session, played individually or in teams and marked as rated. Only Rated Sessions affect Elo. Coop and solo sessions never do.
_Avoid_: VP session, ranked session

**Session Rating**:
The 0–5 star score a player gives a session.
_Avoid_: rating (on its own)

**Position**:
A player's finishing place in a competitive session, using competition ranking: places that share a position skip the ones after them (1, 1, 3, 4, 4, 6). Teammates share their team's position. Every player in a coop session is position 1. Position is the source of truth for every tie and winner.
_Avoid_: rank, place number

**Tied**:
A player whose position is shared by another player or team. Teammates are never tied with each other: a team's players are tied only when the whole team shares its position with another team. Coop sessions are never tied. Stored as `is_tie`, derived from position on every save.
_Avoid_: draw, drawn

**Winner**:
In a competitive session with 2+ players, every player in position 1. Several winners always means a tie for 1st, or a winning team. Such a session always has a winner. In a coop session the group wins or loses together, and a solo player records Won or Lost.

**Session Result**:
A player's result for a session: **Win** when in position 1 (they are a Winner), **Loss** otherwise. Being Tied is separate and never changes it, so a player tied for 1st both won and tied. Every result, filter and count uses this, and every Tie filter or count uses Tied at any position.
_Avoid_: outcome (on its own)

### Tribes

**Tribe Role**:
A member's permission level within one Tribe: SuperAdmin, Admin or Member. A player holds a separate Tribe Role in each Tribe they belong to.
_Avoid_: permission, rank

**SuperAdmin**:
A Tribe member with full control of that Tribe: its settings, members, claim codes and every member's Tribe Role. A Tribe can have several SuperAdmins, and only a SuperAdmin can change a Tribe Role. It never grants anything outside its own Tribe.
_Avoid_: owner, global admin

**Admin**:
A Tribe member who can record and edit the Tribe's sessions, but cannot change Tribe Roles or manage members.
_Avoid_: moderator, editor

**Member**:
A Tribe member who plays in and views the Tribe's sessions and stats, but cannot record or edit sessions.
_Avoid_: player (on its own), user

**Anonymous Player**:
A player recorded in a Tribe's sessions without an account. A user can later Claim them.
_Avoid_: guest, placeholder player

**Claim**:
A user taking over one Anonymous Player's identity and session history, which also makes them a Member of that Tribe. An Anonymous Player can be Claimed only once.
_Avoid_: merge, link account

**Claim Link**:
A single-use link, created by a SuperAdmin, that lets one user Claim one Anonymous Player.
_Avoid_: invite, invite link (an invite joins a Tribe; it does not Claim anyone)
