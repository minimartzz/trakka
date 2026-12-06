import { describe, expect, it } from "vitest";
import { linksFromPositions, moveCard, removeCard } from "@/utils/tieLinks";

// Cards written as "a=b c": a and b tied, c below them
const cards = (layout: string) =>
  layout
    .replace(/=/g, " =")
    .split(" ")
    .map((token) => ({
      id: token.replace("=", ""),
      tiedWithAbove: token.startsWith("="),
    }));

const layout = (list: { id: string; tiedWithAbove: boolean }[]) =>
  list
    .map((c, i) => (i === 0 ? c.id : (c.tiedWithAbove ? "=" : " ") + c.id))
    .join("");

describe("moveCard", () => {
  it("joins a tie when dropped between two tied cards", () => {
    expect(layout(moveCard(cards("a=b c"), 2, 1))).toBe("a=c=b");
  });

  it("stays tied when moved within its tie group", () => {
    expect(layout(moveCard(cards("a=b=c=d"), 1, 2))).toBe("a=c=b=d");
  });

  it("leaves the rest of the group tied when a middle card is moved out", () => {
    expect(layout(moveCard(cards("a=b=c d"), 1, 3))).toBe("a=c d b");
  });

  it("breaks only the moved card's link when it leaves from an edge", () => {
    expect(layout(moveCard(cards("a b=c=d e"), 1, 4))).toBe("a c=d e b");
    expect(layout(moveCard(cards("a b=c=d e"), 3, 0))).toBe("d a b=c e");
  });

  it("lands untied when dropped next to a tie group", () => {
    expect(layout(moveCard(cards("a b=c d"), 3, 1))).toBe("a d b=c");
    expect(layout(moveCard(cards("a=b c"), 2, 0))).toBe("c a=b");
  });
});

describe("removeCard", () => {
  it("keeps the rest tied when a middle card goes, and frees the next card when an edge goes", () => {
    expect(layout(removeCard(cards("a=b=c d"), 1))).toBe("a=c d");
    expect(layout(removeCard(cards("a=b c"), 0))).toBe("b c");
    expect(layout(removeCard(cards("a b=c d"), 2))).toBe("a b d");
  });
});

describe("linksFromPositions", () => {
  it("ties each card to the one above when they share a saved position", () => {
    const saved = [1, 1, 3, 4, 4, 6].map((position, i) => ({
      id: "abcdef"[i],
      position,
    }));

    expect(layout(linksFromPositions(saved))).toBe("a=b c d=e f");
  });

  it("links teams, not teammates: each member carries its team's link", () => {
    const saved = [
      { id: "a1", teamId: "A", position: 1 },
      { id: "a2", teamId: "A", position: 1 },
      { id: "b1", teamId: "B", position: 3 },
      { id: "b2", teamId: "B", position: 3 },
      { id: "c1", teamId: "C", position: 3 },
    ];

    expect(layout(linksFromPositions(saved))).toBe("a1 a2 b1 b2=c1");
  });
});
