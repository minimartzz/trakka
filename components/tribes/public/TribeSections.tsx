// Server-rendered sections of the public tribe page
import { GameImageCard } from "@/components/tribes/public/GameImageCard";
import { cn } from "@/lib/utils";
import type { GameSession } from "@/types/tribes";
import { sessionMode } from "@/utils/sessionPage";
import { format, parseISO } from "date-fns";
import { Trophy, Users } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const TribeHeader: React.FC<{
  name: string;
  description: string;
  image: string;
  dateCreated: string;
  action: React.ReactNode;
}> = ({ name, description, image, dateCreated, action }) => (
  <header className="flex flex-col items-center gap-4 text-center md:flex-row md:gap-6 md:text-left">
    <div className="relative flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-muted md:size-36">
      {image ? (
        <Image
          src={image}
          alt=""
          fill
          sizes="144px"
          className="object-cover"
          priority
        />
      ) : (
        <Users className="size-12 text-muted-foreground" />
      )}
    </div>
    <div className="min-w-0 max-w-full flex-1">
      <h1 className="font-display text-4xl font-bold leading-[1.05] wrap-break-word sm:text-5xl">
        {name}
      </h1>
      {description && (
        <p className="mt-2 max-w-prose wrap-break-word text-muted-foreground">
          {description}
        </p>
      )}
      <p className="mt-1 text-sm text-muted-foreground">
        Created on {format(parseISO(dateCreated), "d MMM yyyy")}
      </p>
    </div>
    <div className="shrink-0">{action}</div>
  </header>
);

// Bottom right of latest session: winning player and their VP
// Team win if coop
const LatestResult: React.FC<{ session: GameSession }> = ({ session }) => {
  const mode = sessionMode({ ...session, numPlayers: session.players.length });
  const winners = session.players.filter((p) => p.isWinner);
  if (mode === "coop" || mode === "solo") {
    return (
      <p className="font-display text-3xl font-bold leading-none">
        {winners.length > 0 ? "Won" : "Lost"}
      </p>
    );
  }

  return (
    <ul
      className={cn(
        "space-y-1.5",
        // Above the card's link, so a very big team can be scrolled
        winners.length > 6 && "relative z-10 max-h-52 overflow-y-auto",
      )}
    >
      {winners.map((w, i) => (
        <li
          // Not the profile id: keys are sent to the browser
          key={i}
          className={cn(
            winners.length > 3 &&
              "flex items-baseline justify-end gap-2 text-sm",
          )}
        >
          <span className="flex min-w-0 items-center justify-end gap-1.5 font-display text-xl font-bold leading-tight">
            <Trophy aria-label="Winner" className="size-4 shrink-0" />
            <span className="truncate">
              {w.isAnonymous ? "Anonymous player" : w.username}
            </span>
          </span>
          {w.victoryPoints !== null && (
            <span className="shrink-0 font-semibold text-white/80">
              {w.victoryPoints} VP
            </span>
          )}
        </li>
      ))}
    </ul>
  );
};

export const LatestSession: React.FC<{
  session: GameSession;
  // The session page is members only
  linked: boolean;
  className?: string;
}> = ({ session, linked, className }) => (
  <GameImageCard
    title="Latest Session"
    image={session.gameImageUrl ?? session.thumbnail}
    sizes="(min-width: 768px) 33vw, 100vw"
    className={className}
  >
    <p className="mt-1 line-clamp-2 font-display text-3xl font-bold leading-tight">
      {linked ? (
        // The ::after covers the card, so all of it opens the session
        <Link
          href={`/session/${session.sessionId}`}
          className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-[3px] focus-visible:after:ring-white focus-visible:after:ring-inset"
        >
          {session.gameTitle}
        </Link>
      ) : (
        session.gameTitle
      )}
    </p>
    <p className="mt-1 text-sm text-white/80">
      {format(parseISO(session.datePlayed), "EEE d MMM yyyy")}
    </p>
    <p className="text-sm text-white/80">
      {plural(session.players.length, "player")}
    </p>
    <div className="mt-auto min-w-0 pt-6 text-right">
      <LatestResult session={session} />
    </div>
  </GameImageCard>
);

export const FavouriteGame: React.FC<{
  game: { gameTitle: string; image: string | null; plays: number };
}> = ({ game }) => (
  <GameImageCard
    title="Favourite Game"
    image={game.image}
    sizes="(min-width: 768px) 33vw, 50vw"
    className="min-h-44 md:min-h-0"
  >
    <p className="mt-1 line-clamp-2 font-display text-2xl font-bold leading-tight">
      {game.gameTitle}
    </p>
    <p className="mt-auto pt-4 text-right font-display text-2xl font-bold leading-none">
      {plural(game.plays, "play")}
    </p>
  </GameImageCard>
);
