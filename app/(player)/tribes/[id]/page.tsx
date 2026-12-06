/**
 * @page PublicTribePage
 * @route `/tribes/[id]`
 *
 * @description Public tribe page: anyone with the link can see a tribe's
 * stats unless it's private, when only its members can. Rendered on every
 * request so a visibility change applies straight away.
 */
import { queryRequestPending } from "@/app/(account)/session/[sessionId]/data";
import {
  getTribeGameSessionsCached,
  getTribeMemberElosCached,
} from "@/app/(account)/tribe/[id]/data";
import GameMix from "@/components/tribes/public/GameMix";
import HallOfFame from "@/components/tribes/public/HallOfFame";
import JoinTribeButton from "@/components/tribes/public/JoinTribeButton";
import MemberHighlights from "@/components/tribes/public/MemberHighlights";
import SessionCalendar from "@/components/tribes/public/SessionCalendar";
import {
  MembersCard,
  MembersRow,
  type MemberEntry,
} from "@/components/tribes/public/TribeMembers";
import {
  FavouriteGame,
  LatestSession,
  TribeHeader,
} from "@/components/tribes/public/TribeSections";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Roles } from "@/lib/interfaces";
import { cn } from "@/lib/utils";
import { absoluteUrl, jsonLd, tribeSchema } from "@/lib/seo";
import { getTribeMembership } from "@/utils/auth";
import { getCallerProfileRow } from "@/utils/fetchServerUser";
import { getAuthUser } from "@/utils/supabase/server";
import { canViewTribe } from "@/utils/tribeAccess";
import {
  favouriteGame,
  gameMix,
  hallOfFame,
  memberHighlights,
  newestFirst,
  sessionsPerDay,
  type TribePageMember,
} from "@/utils/tribePage";
import { processGameSessions } from "@/utils/tribesProcessing";
import { Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPublicTribe, getTribePageMembers, type PublicTribe } from "./data";

type TribeParams = Promise<{ id: string }>;

export async function generateMetadata({
  params,
}: {
  params: TribeParams;
}): Promise<Metadata> {
  const { id } = await params;
  const tribe = await getPublicTribe(id);
  // Only public tribes are indexed; private and locked pages stay out of search
  const base: Metadata = {
    alternates: { canonical: absoluteUrl(`/tribes/${id}`) },
  };
  if (!tribe?.isPublic) {
    return { ...base, title: "Tribe", robots: { index: false, follow: false } };
  }

  const title = `${tribe.name} on Trakka`;
  const description = tribe.description || `${tribe.name}'s board game stats on Trakka`;
  return {
    ...base,
    robots: { index: true, follow: true },
    title: tribe.name,
    description,
    openGraph: {
      title,
      description,
      images: tribe.image ? [{ url: tribe.image }] : undefined,
    },
    twitter: { card: "summary", title, description },
  };
}

const PrivateNotice = () => (
  <div className="flex flex-col items-center py-24 text-center">
    <Lock className="size-8 text-muted-foreground" />
    <h1 className="mt-4 font-display text-4xl font-bold">This tribe is private</h1>
    <p className="mt-2 max-w-sm text-muted-foreground">
      Only its members can see this page.
    </p>
  </div>
);

const ACTION_SIZE = "min-h-11 sm:min-h-9";

const HeaderAction = async ({ tribe }: { tribe: PublicTribe }) => {
  if (await getTribeMembership(tribe.id)) {
    return (
      <Button asChild className={ACTION_SIZE}>
        <Link href={`/tribe/${tribe.id}`}>Open dashboard</Link>
      </Button>
    );
  }

  const caller = await getCallerProfileRow();
  if (!caller) {
    // Signed in without a profile yet: onboarding comes before joining
    return (
      <Button asChild className={ACTION_SIZE}>
        {(await getAuthUser()) ? (
          <Link href="/onboarding">Request to join</Link>
        ) : (
          <Link href={`/login?tab=login&next=/tribes/${tribe.id}`}>Sign in to join</Link>
        )}
      </Button>
    );
  }

  return (
    <JoinTribeButton
      tribe={{ id: tribe.id, name: tribe.name }}
      requestPending={await queryRequestPending(caller.id, tribe.id)}
    />
  );
};

// SuperAdmins first, then alphabetical. Only what the list shows is sent on.
const memberEntries = (members: TribePageMember[]): MemberEntry[] =>
  members
    .filter((m) => !m.isAnonymous)
    .map(({ username, image, isPublic, roleId }) => ({
      username,
      image,
      isPublic,
      isSuperAdmin: roleId === Roles.SuperAdmin,
    }))
    .sort(
      (a, b) =>
        Number(b.isSuperAdmin) - Number(a.isSuperAdmin) ||
        a.username.localeCompare(b.username),
    );

const toHolders = (members: TribePageMember[]) =>
  members.map(({ username, image }) => ({ username, image }));

const TribeStats = async ({
  tribe,
  isMember,
}: {
  tribe: PublicTribe;
  isMember: boolean;
}) => {
  const [members, logs, elos] = await Promise.all([
    getTribePageMembers(tribe.id),
    getTribeGameSessionsCached(tribe.id),
    getTribeMemberElosCached(tribe.id),
  ]);
  const sessions = newestFirst(processGameSessions(logs));
  const [latest] = sessions;
  const favourite = favouriteGame(sessions);
  const entries = memberEntries(members);
  const awards = hallOfFame(sessions, members);
  const first = sessions.at(-1)?.datePlayed;

  return (
    <>
      <TribeHeader
        name={tribe.name}
        description={tribe.description}
        image={tribe.image}
        dateCreated={tribe.dateCreated}
        action={<HeaderAction tribe={tribe} />}
      />
      <MembersRow members={entries} className="mt-6 md:hidden" />
      <hr className="my-6 border-border md:my-8" />

      <div
        className={cn(
          "grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4",
          latest && "md:h-104 md:grid-rows-2",
        )}
      >
        {latest && favourite ? (
          <>
            <LatestSession
              session={latest}
              linked={isMember}
              className="col-span-2 min-h-72 md:col-span-1 md:row-span-2 md:min-h-0"
            />
            <FavouriteGame game={favourite} />
            <MemberHighlights highlights={memberHighlights(members, elos, sessions)} />
          </>
        ) : (
          <p className="col-span-2 self-start rounded-xl border bg-card p-6 text-muted-foreground">
            No sessions yet
          </p>
        )}
        <MembersCard
          members={entries}
          className={cn(
            "hidden md:col-start-3 md:row-start-1 md:flex",
            latest ? "md:row-span-2" : "md:max-h-104",
          )}
        />
      </div>

      {latest && (
        <div className="mt-8 space-y-8">
          <section>
            <h2 className="mb-3 text-2xl">Session Calendar</h2>
            <SessionCalendar
              perDay={sessionsPerDay(sessions)}
              since={first && first < tribe.dateCreated ? first : tribe.dateCreated}
            />
          </section>
          <section>
            <h2 className="mb-3 text-2xl">Hall of Fame</h2>
            <HallOfFame
              awards={[
                {
                  title: "The Champ",
                  description: "Most wins in the tribe",
                  color: "amber",
                  holders: toHolders(awards.champ),
                },
                {
                  title: "The Iron Streak",
                  description: "Longest winning streak",
                  color: "rose",
                  holders: toHolders(awards.ironStreak),
                },
                {
                  title: "The Giant Slayer",
                  description: "Beaten the higher ELO players the most",
                  color: "violet",
                  holders: toHolders(awards.giantSlayer),
                },
                {
                  title: "The Regular",
                  description: "Most sessions played",
                  color: "emerald",
                  holders: toHolders(awards.regular),
                },
              ]}
            />
          </section>
          <section>
            <h2 className="mb-3 text-2xl">Game Mix</h2>
            <GameMix games={gameMix(sessions)} />
          </section>
        </div>
      )}
    </>
  );
};

const TribeContent = async ({ params }: { params: TribeParams }) => {
  const { id } = await params;
  const tribe = await getPublicTribe(id);
  if (!tribe) notFound();
  if (!(await canViewTribe(tribe.id))) return <PrivateNotice />;

  const membership = await getTribeMembership(tribe.id);

  return (
    <>
      {tribe.isPublic && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(tribeSchema(tribe)) }}
        />
      )}
      {!tribe.isPublic && (
        <p className="mb-6 rounded-lg border px-4 py-3 text-sm">
          Only members can see this
          {membership?.roleId === Roles.SuperAdmin && (
            <>
              {" - "}
              <Link
                href={`/tribe/${tribe.id}/edit`}
                className="font-semibold text-primary underline underline-offset-4"
              >
                make it public in Tribe settings
              </Link>
            </>
          )}
        </p>
      )}
      <TribeStats tribe={tribe} isMember={membership !== null} />
    </>
  );
};

const TribePageSkeleton = () => (
  <div className="space-y-6">
    <div className="flex flex-col items-center gap-4 md:flex-row md:gap-6">
      <Skeleton className="size-28 rounded-2xl md:size-36" />
      <div className="flex flex-col items-center gap-2 md:items-start">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-4 w-36" />
      </div>
    </div>
    <div className="grid grid-cols-2 gap-3 md:h-104 md:grid-cols-3 md:grid-rows-2 md:gap-4">
      <Skeleton className="col-span-2 h-72 rounded-xl md:col-span-1 md:row-span-2 md:h-full" />
      <Skeleton className="h-44 rounded-xl md:h-full" />
      <Skeleton className="h-44 rounded-xl md:h-full" />
      <Skeleton className="hidden rounded-xl md:col-start-3 md:row-span-2 md:row-start-1 md:block" />
    </div>
    <Skeleton className="h-44 w-full rounded-xl" />
    <Skeleton className="h-36 w-full rounded-xl" />
    <Skeleton className="h-96 w-full rounded-xl" />
  </div>
);

const Page = ({ params }: { params: TribeParams }) => (
  <main className="mx-auto w-full max-w-6xl px-4 pt-24 pb-16 sm:px-8 sm:pt-28">
    <Suspense fallback={<TribePageSkeleton />}>
      <TribeContent params={params} />
    </Suspense>
  </main>
);

export default Page;
