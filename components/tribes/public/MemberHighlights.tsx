"use client";

import { CalibratingMark } from "@/components/GameSessionCard";
import { GameImageLayer } from "@/components/tribes/public/GameImageCard";
import { cn } from "@/lib/utils";
import { ELO_TIER_CLASS, eloTier } from "@/utils/elo";
import type { memberHighlights } from "@/utils/tribePage";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

const ROTATE_MS = 6000;

// Rotates through the members. Pressing the card moves to the next one and
// stops the rotation: touch has no hover to pause it, and on reduced motion
// nothing rotates, so it's the only way through them.
const MemberHighlights: React.FC<{
  highlights: ReturnType<typeof memberHighlights>;
}> = ({ highlights }) => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [stopped, setStopped] = useState(false);
  const reduceMotion = useReducedMotion();
  const several = highlights.length > 1;

  const next = () => {
    setStopped(true);
    setIndex((i) => (i + 1) % highlights.length);
  };

  useEffect(() => {
    if (!several || paused || stopped || reduceMotion) return;
    const timer = setTimeout(
      () => setIndex((i) => (i + 1) % highlights.length),
      ROTATE_MS,
    );
    return () => clearTimeout(timer);
  }, [index, several, paused, stopped, reduceMotion, highlights.length]);

  const current = highlights[index];

  return (
    <section
      className="relative isolate flex min-h-44 min-w-0 flex-col overflow-hidden rounded-xl bg-[oklch(20.44%_0.0215_263.92)] p-4 text-white md:min-h-0"
      // Touch has no hover to end, so a tap would leave it paused
      onPointerEnter={(e) => e.pointerType === "mouse" && setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={(e) => e.target.matches(":focus-visible") && setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <h2 className="text-sm font-semibold text-white/80">Member Highlights</h2>

      {current ? (
        <>
          <AnimatePresence initial={false}>
            <motion.div
              key={current.username}
              className="absolute inset-0 -z-10"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.6 }}
            >
              <GameImageLayer
                image={current.image}
                sizes="(min-width: 768px) 33vw, 50vw"
              />
            </motion.div>
          </AnimatePresence>
          <div className="relative mt-1 min-h-28 flex-1 md:min-h-0">
            <AnimatePresence initial={false}>
              <motion.div
                key={current.username}
                className="absolute inset-0 flex flex-col"
                initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduceMotion ? 0 : -12 }}
                transition={{ duration: reduceMotion ? 0 : 0.45, ease: "easeOut" }}
              >
                <p className="truncate font-display text-2xl font-bold leading-tight">
                  {current.username}
                </p>
                <p className="line-clamp-2 text-sm text-white/80">{current.gameTitle}</p>
                <p className="mt-auto text-right">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-lg px-2.5 py-1 font-display text-xl font-bold tabular-nums",
                      ELO_TIER_CLASS[eloTier(current.elo)],
                    )}
                  >
                    ELO {current.elo}
                    {current.calibrating && <CalibratingMark />}
                  </span>
                </p>
              </motion.div>
            </AnimatePresence>
          </div>
          {several && (
            <button
              type="button"
              onClick={next}
              aria-label="Show the next member and stop rotating"
              className="absolute inset-0 z-20 cursor-pointer rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-white focus-visible:ring-inset"
            />
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-white/80">No member Elo to show yet.</p>
      )}
    </section>
  );
};

export default MemberHighlights;
