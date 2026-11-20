# Ties and winners are derived from position

Ties used to be a "Tied" checkbox on each player, separate from finishing order and from the Winner checkbox. The checkbox fed `is_tie`, while `position` was worked out from row order, scores and the checkboxes. The two could disagree, and pages read three different definitions of a tie: the `is_tie` flag, a shared position, and "more than one winner". Elo already read only position.

Position is now the only input. In the session form, the card order is the finishing order, and the user links tied cards explicitly. On the server, `is_tie`, `is_winner` and `win_contrib` are derived from position by one shared helper, and anything the client sends for them is ignored. The server also rejects any position list that isn't a valid competition ranking. This keeps every row consistent with itself, though it can't make the data true: position still comes from the client, and only the person logging the game knows the real finishing order. `is_tie` is kept as a stored column, not dropped, so the recent-games Tie filter stays a plain `WHERE`.

## Consequences

- Existing rows are not backfilled. Old sessions can still have an `is_tie` that disagrees with their positions, until someone edits and saves them.
- Competitive sessions with 2+ players can't record "nobody wins". A collective loss is logged as a coop session. Solo sessions keep a manual Won/Lost, because a single player is always position 1.
- Every page reads the same definitions (see Tied and Session Result in `CONTEXT.md`). Pairwise head-to-head comparisons still compare positions directly.
