"use client";

// GitHub-style play frequency. Squares keep their size, so a wider card shows
// more weeks; the rest of the history is a sideways scroll away.
import ChartTip from "@/components/tribes/public/ChartTip";
import { useContainerSize } from "@/hooks/useContainerSize";
import { cn } from "@/lib/utils";
import {
  addDays,
  addWeeks,
  differenceInCalendarWeeks,
  format,
  parseISO,
  startOfWeek,
} from "date-fns";
import { useEffect, useMemo, useRef, useState } from "react";

const CELL = 12;
const GAP = 3;
const PITCH = CELL + GAP;
const MONTH_ROW = 18;
const HEIGHT = MONTH_ROW + 7 * PITCH;
// 0, 1, 2, 3 and 4+ sessions in a day
const LEVELS = [
  "bg-muted",
  "bg-primary/30",
  "bg-primary/55",
  "bg-primary/80",
  "bg-primary",
];
const WEEKDAYS = ["Mon", "", "Wed", "", "Fri", "", ""];

const dayKey = (date: Date) => format(date, "yyyy-MM-dd");
const dayLabel = (day: string, count: number) =>
  `${count === 0 ? "No sessions" : count === 1 ? "1 session" : `${count} sessions`} on ${format(parseISO(day), "d MMM yyyy")}`;
const monday = (date: Date) => startOfWeek(date, { weekStartsOn: 1 });

// Columns of days, oldest week first. Starts at `from`, or further back when
// the card has room for more weeks than the tribe has history.
const calendarWeeks = (from: Date, to: Date, room: number) => {
  const history =
    differenceInCalendarWeeks(to, from, { weekStartsOn: 1 }) + 1;
  const count = Math.max(history, room);
  const first = addWeeks(monday(to), 1 - count);

  return Array.from({ length: count }, (_, w) => {
    const days = Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d));
    const firstOfMonth = days.find((d) => d.getDate() === 1);
    return {
      days: days.filter((d) => d <= to),
      month:
        firstOfMonth && firstOfMonth <= to
          ? format(firstOfMonth, firstOfMonth.getMonth() === 0 ? "MMM yyyy" : "MMM")
          : null,
    };
  });
};

const SessionCalendar: React.FC<{
  perDay: Record<string, number>;
  // First day of the tribe's history
  since: string;
}> = ({ perDay, since }) => {
  const [ref, { width }] = useContainerSize();
  const scroller = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ label: string; x: number; y: number } | null>(null);

  // Only drawn once measured, in the browser, so "today" is the viewer's
  const room = Math.floor((width + GAP) / PITCH);
  const weeks = useMemo(() => {
    if (room <= 0) return [];
    const last = Object.keys(perDay).sort().at(-1);
    const today = parseISO(dayKey(new Date()));
    // A player ahead of the viewer's timezone can already be on tomorrow
    const to = last && parseISO(last) > today ? addDays(today, 1) : today;
    return calendarWeeks(parseISO(since), to, room);
  }, [perDay, since, room]);

  // Open on today, at the right edge
  useEffect(() => {
    scroller.current?.scrollTo({
      left: scroller.current.scrollWidth,
      behavior: "instant",
    });
  }, [weeks.length]);

  const showTip = (e: React.PointerEvent | React.MouseEvent) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-day]");
    const box = scroller.current?.getBoundingClientRect();
    if (!cell || !box) return setTip(null);
    const day = cell.dataset.day!;
    const count = perDay[day] ?? 0;
    const rect = cell.getBoundingClientRect();
    setTip({
      label: dayLabel(day, count),
      x: rect.left - box.left + rect.width / 2,
      y: rect.top - box.top,
    });
  };

  // Kept out of the hover state's way: a long history is thousands of squares
  const grid = useMemo(
    () => (
      <div className="flex w-max min-w-full justify-end" style={{ gap: GAP }}>
        {weeks.map(({ days, month }) => (
          <div key={dayKey(days[0])} className="relative" style={{ width: CELL }}>
            <div style={{ height: MONTH_ROW }}>
              {month && (
                <span className="absolute top-0 left-0 text-[11px] leading-none whitespace-nowrap text-muted-foreground">
                  {month}
                </span>
              )}
            </div>
            {days.map((day) => {
              const key = dayKey(day);
              return (
                <div
                  key={key}
                  data-day={key}
                  className={cn("rounded-[2px]", LEVELS[Math.min(perDay[key] ?? 0, 4)])}
                  style={{ width: CELL, height: CELL, marginBottom: GAP }}
                />
              );
            })}
          </div>
        ))}
      </div>
    ),
    [weeks, perDay],
  );

  const daysPlayed = useMemo(
    () => (
      <ul className="sr-only">
        {Object.keys(perDay)
          .sort()
          .reverse()
          .map((day) => (
            <li key={day}>{dayLabel(day, perDay[day])}</li>
          ))}
      </ul>
    ),
    [perDay],
  );

  const total = Object.values(perDay).reduce((sum, n) => sum + n, 0);

  return (
    <div className="relative rounded-xl border bg-card p-4 sm:p-6">
      <div className="flex gap-2">
        <div
          aria-hidden
          className="shrink-0 text-[10px] leading-none text-muted-foreground"
          style={{ paddingTop: MONTH_ROW }}
        >
          {WEEKDAYS.map((label, i) => (
            <div key={i} className="flex items-center" style={{ height: PITCH }}>
              {label}
            </div>
          ))}
        </div>

        <div ref={ref} className="relative min-w-0 flex-1">
          <div
            ref={scroller}
            tabIndex={0}
            role="region"
            aria-label={`${total} ${total === 1 ? "session" : "sessions"} since ${format(parseISO(since), "d MMM yyyy")}, by day`}
            className="overflow-x-auto rounded-sm pb-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-safe:scroll-smooth"
            style={{ minHeight: HEIGHT }}
            onPointerOver={showTip}
            onClick={showTip}
            onPointerLeave={() => setTip(null)}
            onScroll={() => setTip(null)}
            onBlur={() => setTip(null)}
          >
            {grid}
          </div>
          {tip && (
            <ChartTip x={tip.x} y={tip.y} width={width}>
              {tip.label}
            </ChartTip>
          )}
        </div>
      </div>

      {/* The squares' content for screen readers */}
      {daysPlayed}

      <div
        aria-hidden
        className="mt-2 flex items-center justify-end gap-1 text-xs text-muted-foreground"
      >
        <span className="mr-1">Less</span>
        {LEVELS.map((level) => (
          <span key={level} className={cn("size-3 rounded-[2px]", level)} />
        ))}
        <span className="ml-1">More</span>
      </div>
    </div>
  );
};

export default SessionCalendar;
