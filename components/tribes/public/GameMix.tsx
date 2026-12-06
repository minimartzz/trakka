"use client";

// Bubble map of every game the tribe has played: complexity across, typical
// player count up, bubble area by plays. Zooming spreads the axes while the
// bubbles keep their size, so overlapping games come apart.
import ChartTip from "@/components/tribes/public/ChartTip";
import { Button } from "@/components/ui/button";
import { useContainerSize } from "@/hooks/useContainerSize";
import { cn } from "@/lib/utils";
import type { gameMix } from "@/utils/tribePage";
import * as d3 from "d3";
import { Hash, Minus, Plus, Users, Weight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

const HEIGHT = 360;
// Room for the axis title, a gap, then the player counts
const LEFT = 48;
const BOTTOM = 40;
const MIN_RADIUS = 5;
const MAX_ZOOM = 8;
const ZOOM_STEP = 1.5;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const TICK = "fill-muted-foreground text-[11px]";

const GameMix: React.FC<{ games: ReturnType<typeof gameMix> }> = ({ games }) => {
  const [ref, { width }] = useContainerSize();
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown>>(null);
  const [transform, setTransform] = useState(d3.zoomIdentity);
  const [activeId, setActiveId] = useState<number | null>(null);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");

  // BGG has no weight for some games, so they have no place on the map
  const plotted = games.flatMap((g) =>
    g.weight !== null && g.weight > 0 ? [{ ...g, weight: g.weight }] : [],
  );
  const unplotted = games.filter((g) => !g.weight || g.weight <= 0);

  const plotBottom = HEIGHT - BOTTOM;
  const maxRadius = Math.min(52, width / 9);
  const maxPlays = Math.max(1, ...plotted.map((g) => g.plays));
  // From 1 up to the tribe's largest average table size
  const high = Math.max(2, ...plotted.map((g) => Math.ceil(g.players)));
  // The largest bubble's radius is kept clear on every side, so none is cut off
  const baseX = d3
    .scaleLinear()
    .domain([1, 5])
    .range([LEFT + maxRadius, width - maxRadius]);
  const baseY = d3
    .scaleLinear()
    .domain([1, high])
    .range([plotBottom - maxRadius, maxRadius]);
  const x = transform.rescaleX(baseX);
  const y = transform.rescaleY(baseY);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || width === 0) return;
    const plot: [[number, number], [number, number]] = [
      [LEFT, 0],
      [width, plotBottom],
    ];
    const behavior = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, MAX_ZOOM])
      .extent(plot)
      .translateExtent(plot)
      // Plain scrolling and one-finger swipes keep scrolling the page; pinches
      // (ctrl + wheel on trackpads) zoom, and once zoomed in a drag pans
      .filter((e) =>
        e.type === "wheel"
          ? e.ctrlKey || e.metaKey
          : e.type === "touchstart"
            ? e.touches.length > 1 || d3.zoomTransform(svg).k > 1
            : !e.button,
      )
      .on("zoom", (e) => setTransform(e.transform));
    d3.select(svg).call(behavior);
    zoomRef.current = behavior;
    return () => {
      d3.select(svg).on(".zoom", null);
    };
  }, [width, plotBottom]);

  const zoomBy = (k: number) => {
    if (svgRef.current && zoomRef.current)
      d3.select(svgRef.current).call(zoomRef.current.scaleBy, k);
  };

  // Already most played first, so small bubbles are drawn over large ones
  const bubbles = plotted.map((g) => ({
    ...g,
    cx: x(g.weight),
    cy: y(g.players),
    r: Math.max(MIN_RADIUS, maxRadius * Math.sqrt(g.plays / maxPlays)),
  }));
  const active = bubbles.find((b) => b.gameId === activeId);
  const inPlot = (b: (typeof bubbles)[number]) =>
    b.cx >= LEFT && b.cx <= width && b.cy >= 0 && b.cy <= plotBottom;
  const xTicks = x.ticks(5).filter((t) => x(t) >= LEFT && x(t) <= width);
  // Whole player counts only, counted from 1 and thinned out once they'd crowd
  const [yLow, yHigh] = y.domain();
  const yStep = Math.max(1, Math.ceil((yHigh - yLow) / 6));
  const yTicks = d3
    .range(Math.max(1, Math.ceil(yLow)), Math.floor(yHigh) + 1)
    .filter((n) => (n - 1) % yStep === 0);

  return (
    <div className="relative rounded-xl border bg-card p-4 sm:p-6">
      <div className="mb-2 flex items-center justify-end gap-2">
        <p className="mr-auto text-xs text-muted-foreground">
          Pinch or ctrl + scroll to zoom, drag to pan
        </p>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Zoom out"
          disabled={transform.k <= 1}
          onClick={() => zoomBy(1 / ZOOM_STEP)}
        >
          <Minus />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Zoom in"
          disabled={transform.k >= MAX_ZOOM}
          onClick={() => zoomBy(ZOOM_STEP)}
        >
          <Plus />
        </Button>
      </div>
      <div ref={ref} className="relative w-full" style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg
            ref={svgRef}
            width={width}
            height={HEIGHT}
            // Arrow keys step through the bubbles, most played first
            tabIndex={0}
            role="group"
            aria-label="Games by complexity and player count. Use the arrow keys to step through them."
            className={cn(
              "rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              transform.k > 1 && "cursor-grab active:cursor-grabbing",
            )}
            onKeyDown={(e) => {
              const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
              if (!by || bubbles.length === 0) return;
              e.preventDefault();
              const at = bubbles.findIndex((b) => b.gameId === activeId);
              const to = at === -1 ? 0 : (at + by + bubbles.length) % bubbles.length;
              setActiveId(bubbles[to].gameId);
            }}
            onBlur={() => setActiveId(null)}
            onClick={() => setActiveId(null)}
          >
            <defs>
              <clipPath id={`${id}-plot`}>
                <rect x={LEFT} y={0} width={width - LEFT} height={plotBottom} />
              </clipPath>
              {/* One circle in each image's own box crops every thumbnail */}
              <clipPath id={`${id}-thumb`} clipPathUnits="objectBoundingBox">
                <circle cx={0.5} cy={0.5} r={0.5} />
              </clipPath>
            </defs>

            {yTicks.map((n) => (
              <text
                key={n}
                x={LEFT - 8}
                y={y(n)}
                dy="0.35em"
                textAnchor="end"
                className={TICK}
              >
                {n}
              </text>
            ))}
            {xTicks.map((w) => (
              <text
                key={w}
                x={x(w)}
                y={plotBottom + 14}
                textAnchor="middle"
                className={TICK}
              >
                {w}
              </text>
            ))}
            <text
              x={(LEFT + width) / 2}
              y={HEIGHT - 4}
              textAnchor="middle"
              className={TICK}
            >
              Complexity
            </text>
            <text
              transform={`translate(10 ${plotBottom / 2}) rotate(-90)`}
              textAnchor="middle"
              className={TICK}
            >
              Typical players
            </text>

            <g clipPath={`url(#${id}-plot)`}>
              {bubbles.map((b) => (
                <g
                  key={b.gameId}
                  className="cursor-pointer"
                  onPointerEnter={(e) => e.pointerType === "mouse" && setActiveId(b.gameId)}
                  onPointerLeave={(e) => e.pointerType === "mouse" && setActiveId(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveId(b.gameId);
                  }}
                >
                  {/* Shows while the thumbnail loads, or when there is none */}
                  <circle
                    cx={b.cx}
                    cy={b.cy}
                    r={b.r}
                    className="fill-[color-mix(in_oklab,var(--primary)_85%,black)]"
                  />
                  {b.image && (
                    <image
                      href={b.image}
                      x={b.cx - b.r}
                      y={b.cy - b.r}
                      width={2 * b.r}
                      height={2 * b.r}
                      preserveAspectRatio="xMidYMid slice"
                      clipPath={`url(#${id}-thumb)`}
                    />
                  )}
                  <circle
                    cx={b.cx}
                    cy={b.cy}
                    r={b.r}
                    fill="none"
                    className={b.gameId === activeId ? "stroke-foreground" : "stroke-card"}
                    strokeWidth={b.gameId === activeId ? 2 : 1.5}
                  />
                </g>
              ))}
            </g>
          </svg>
        )}
        {active && inPlot(active) && (
          <ChartTip x={active.cx} y={active.cy - active.r} width={width}>
            <span className="block font-semibold">{active.title}</span>
            <span className="mt-1 flex justify-center gap-4">
              <span className="flex flex-col items-center gap-0.5">
                <Hash className="size-3.5" aria-hidden />
                {active.plays}
                <span className="sr-only"> {active.plays === 1 ? "play" : "plays"},</span>
              </span>
              <span className="flex flex-col items-center gap-0.5">
                <Users className="size-3.5" aria-hidden />
                {active.players.toFixed(1)}
                <span className="sr-only"> typical players,</span>
              </span>
              <span className="flex flex-col items-center gap-0.5">
                <Weight className="size-3.5" aria-hidden />
                {active.weight.toFixed(1)}
                <span className="sr-only"> complexity</span>
              </span>
            </span>
          </ChartTip>
        )}
      </div>

      {unplotted.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          No BGG complexity, so not on the map:{" "}
          {unplotted.map((g) => `${g.title} (${plural(g.plays, "play")})`).join(", ")}
        </p>
      )}

      {/* The map's content for screen readers */}
      <ul className="sr-only">
        {plotted.map((g) => (
          <li key={g.gameId}>
            {g.title}: {plural(g.plays, "play")}, complexity {g.weight.toFixed(1)},{" "}
            {g.players.toFixed(1)} players on average
          </li>
        ))}
      </ul>
    </div>
  );
};

export default GameMix;
