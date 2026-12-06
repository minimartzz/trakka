"use client";

import MemberAvatar from "@/components/tribes/public/MemberAvatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useContainerSize } from "@/hooks/useContainerSize";
import { cn } from "@/lib/utils";
import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

export interface MemberEntry {
  username: string;
  image: string;
  // Private profiles have no page to open
  isPublic: boolean;
  isSuperAdmin: boolean;
}

const FOCUS = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring";
const superAdminRing = (member: MemberEntry) =>
  member.isSuperAdmin &&
  "ring-2 ring-accent-5 ring-offset-2 ring-offset-background";

const MemberList: React.FC<{ members: MemberEntry[] }> = ({ members }) => (
  <ul className="space-y-1">
    {members.map((m) => {
      const row = (
        <>
          <MemberAvatar
            username={m.username}
            image={m.image}
            className={cn("size-9", superAdminRing(m))}
          />
          <span className="min-w-0 truncate font-medium">{m.username}</span>
          {m.isSuperAdmin && <span className="sr-only">(SuperAdmin)</span>}
        </>
      );
      const layout = "flex min-h-12 items-center gap-3 rounded-md px-2 py-1";
      return (
        <li key={m.username}>
          {m.isPublic ? (
            <Link
              href={`/player/${m.username}`}
              className={cn(layout, FOCUS, "transition-colors hover:bg-muted/60")}
            >
              {row}
            </Link>
          ) : (
            <div className={layout}>{row}</div>
          )}
        </li>
      );
    })}
  </ul>
);

// Desktop: scrolls inside the card, which stays level with Latest Session
export const MembersCard: React.FC<{
  members: MemberEntry[];
  className?: string;
}> = ({ members, className }) => (
  <section
    className={cn("min-h-0 flex-col rounded-xl border bg-card p-4", className)}
  >
    <h2 className="text-sm font-semibold text-muted-foreground">Members</h2>
    <div
      tabIndex={0}
      role="region"
      aria-label="Members"
      className={cn("-mx-2 mt-2 min-h-0 flex-1 overflow-y-auto rounded-md", FOCUS)}
    >
      <MemberList members={members} />
    </div>
  </section>
);

const AVATAR = 44;
const GAP = 8;

// Mobile: one row of avatars, the rest behind "…"
export const MembersRow: React.FC<{
  members: MemberEntry[];
  className?: string;
}> = ({ members, className }) => {
  const [ref, { width }] = useContainerSize();
  const [open, setOpen] = useState(false);

  const fit = Math.floor((width + GAP) / (AVATAR + GAP));
  const overflowing = width > 0 && members.length > fit;
  const shown = overflowing ? members.slice(0, Math.max(0, fit - 1)) : members;

  return (
    <section className={className}>
      <h2 className="text-sm font-semibold text-muted-foreground">Members</h2>
      {/* Clipped until measured; the padding leaves room for the rings */}
      <div className="-mx-1 mt-1 overflow-hidden p-1">
        <div ref={ref} className="flex" style={{ gap: GAP }}>
          {shown.map((m) => {
            const avatar = (
              <MemberAvatar
                username={m.username}
                image={m.image}
                className={cn("size-10", superAdminRing(m))}
              />
            );
            const label = m.isSuperAdmin ? `${m.username} (SuperAdmin)` : m.username;
            const layout =
              "flex size-11 shrink-0 items-center justify-center rounded-full";
            return m.isPublic ? (
              <Link
                key={m.username}
                href={`/player/${m.username}`}
                aria-label={label}
                className={cn(layout, FOCUS)}
              >
                {avatar}
              </Link>
            ) : (
              <span key={m.username} role="img" aria-label={label} className={layout}>
                {avatar}
              </span>
            );
          })}
          {overflowing && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Show all members"
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-full border text-muted-foreground",
                FOCUS,
              )}
            >
              <Ellipsis className="size-5" />
            </button>
          )}
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Members</DialogTitle>
            <DialogDescription className="sr-only">
              Everyone in this tribe
            </DialogDescription>
          </DialogHeader>
          <div className="-mx-2 max-h-[60vh] overflow-y-auto">
            <MemberList members={members} />
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
};
