"use client";

import MemberAvatar from "@/components/tribes/public/MemberAvatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Info } from "lucide-react";
import { useRef, useState } from "react";

interface Holder {
  username: string;
  image: string;
}

const NAMES_SHOWN = 2;
const AVATARS_SHOWN = 3;

const AvatarStack: React.FC<{ holders: Holder[] }> = ({ holders }) => (
  <span className="flex shrink-0 -space-x-3">
    {holders.slice(0, AVATARS_SHOWN).map((h) => (
      <MemberAvatar
        key={h.username}
        username={h.username}
        image={h.image}
        className="size-8 ring-2 ring-card sm:size-10"
      />
    ))}
  </span>
);

// Several holders: names cut to "+N", with the full list on hover or tap
const SharedHolders: React.FC<{ title: string; holders: Holder[] }> = ({
  title,
  holders,
}) => {
  const [open, setOpen] = useState(false);
  const hovering = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const extra = holders.length - NAMES_SHOWN;

  const onPointerEnter = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(closeTimer.current);
    hovering.current = true;
    setOpen(true);
  };
  // Closes late enough for the mouse to cross into the list and scroll it
  const onPointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    hovering.current = false;
    closeTimer.current = setTimeout(() => setOpen(false), 150);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        // Hover has already opened it, so a click mustn't toggle it shut
        onClick={(e) => hovering.current && e.preventDefault()}
        className="relative flex min-h-11 w-full min-w-0 flex-col items-end justify-between gap-2 rounded-md lg:flex-row lg:items-center text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="w-full min-w-0 text-sm font-medium lg:w-auto">
          <span className="hidden sm:block line-clamp-2 wrap-break-word">
            {holders
              .slice(0, NAMES_SHOWN)
              .map((h) => h.username)
              .join(", ")}
          </span>
          {extra > 0 && (
            <span className="hidden sm:block text-muted-foreground">
              +{extra}
            </span>
          )}
        </span>
        <AvatarStack holders={holders} />
      </PopoverTrigger>
      <PopoverContent
        aria-label={title}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        // Hovering mustn't move focus; the keyboard needs it, to scroll the list
        onOpenAutoFocus={(e) => hovering.current && e.preventDefault()}
        tabIndex={0}
        className="max-h-64 w-56 overflow-y-auto p-3"
      >
        <ul className="space-y-2">
          {holders.map((h) => (
            <li key={h.username} className="flex items-center gap-2 text-sm">
              <MemberAvatar
                username={h.username}
                image={h.image}
                className="size-7"
              />
              <span className="min-w-0 truncate">{h.username}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
};

const AWARD_COLORS = {
  amber: "var(--color-amber-500)",
  rose: "var(--color-rose-500)",
  violet: "var(--accent-5)",
  emerald: "var(--color-emerald-500)",
};

// Opens on tap as well as hover, for phones
const AwardInfo: React.FC<{ title: string; description: string }> = ({
  title,
  description,
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={`About ${title}`}
          className="-my-3 -mr-3 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:-my-1 sm:-mr-1.5 sm:size-7"
        >
          <Info className="size-4" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-60">{description}</TooltipContent>
    </Tooltip>
  );
};

const HallOfFame: React.FC<{
  awards: {
    title: string;
    description: string;
    color: keyof typeof AWARD_COLORS;
    holders: Holder[];
  }[];
}> = ({ awards }) => (
  <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
    {awards.map(({ title, description, color, holders }) => (
      <div
        key={title}
        className="relative flex min-h-36 min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-xl border bg-card p-4"
      >
        {/* Mesh gradient as on the dashboard stat cards, in the award's one colour */}
        <div
          aria-hidden
          style={{ "--award": AWARD_COLORS[color] } as React.CSSProperties}
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_120%_at_85%_15%,var(--award)_0%,transparent_55%),radial-gradient(110%_110%_at_15%_25%,var(--award)_0%,transparent_45%),radial-gradient(130%_130%_at_50%_100%,var(--award)_0%,transparent_60%)] opacity-45 dark:opacity-35"
        />
        {/* Lifts the bottom-left corner so the holder names keep contrast */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-linear-to-tr from-background/85 via-background/25 to-transparent"
        />
        <div className="relative flex items-center justify-between gap-1">
          <h3 className="min-w-0 font-display text-lg font-bold leading-tight sm:text-xl">
            {title}
          </h3>
          <AwardInfo title={title} description={description} />
        </div>
        {holders.length === 0 ? (
          <p className="relative text-muted-foreground">—</p>
        ) : holders.length === 1 ? (
          <div className="relative flex min-h-11 items-center justify-end sm:justify-between gap-2">
            <span className="hidden sm:block line-clamp-2 min-w-0 text-sm font-medium wrap-break-word">
              {holders[0].username}
            </span>
            <AvatarStack holders={holders} />
          </div>
        ) : (
          <SharedHolders title={title} holders={holders} />
        )}
      </div>
    ))}
  </div>
);

export default HallOfFame;
