// Tie links between session form cards (see docs/adr/0003). Each card after
// the first may be tied with the card above it; tied cards are always adjacent.
interface LinkedCard {
  tiedWithAbove: boolean;
}

// Taking a card out keeps the card below it tied only if both links were set,
// i.e. the card was in the middle of a tie group.
export const removeCard = <T extends LinkedCard>(
  cards: T[],
  index: number,
): T[] => {
  const next = cards.filter((_, i) => i !== index);
  const below = next[index];
  if (below) {
    next[index] = {
      ...below,
      tiedWithAbove: below.tiedWithAbove && cards[index].tiedWithAbove,
    };
  }
  return next;
};

// Moves a card to its final index. It joins a tie only when dropped between
// two cards of the same tie group; otherwise it lands untied.
export const moveCard = <T extends LinkedCard>(
  cards: T[],
  from: number,
  to: number,
): T[] => {
  const next = removeCard(cards, from);
  const joins = next[to]?.tiedWithAbove ?? false;
  next.splice(to, 0, { ...cards[from], tiedWithAbove: joins });
  return next;
};

// Rebuilds links from saved positions, given cards in finishing order. A team
// is one card: each member carries the link of its team against the team above.
export const linksFromPositions = <
  T extends { id: string; teamId?: string | null; position: number },
>(
  rows: T[],
): (T & LinkedCard)[] => {
  let prevKey: string | null = null;
  let prevPosition = 0;
  let tied = false;
  return rows.map((row) => {
    const key = row.teamId ?? row.id;
    if (key !== prevKey) {
      tied = prevKey !== null && row.position === prevPosition;
      prevKey = key;
      prevPosition = row.position;
    }
    return { ...row, tiedWithAbove: tied };
  });
};
