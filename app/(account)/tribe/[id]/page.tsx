import { SelectGroup } from "@/db/schema/group";
import { SelectProfile } from "@/db/schema/profile";
import fetchUser from "@/utils/fetchServerUser";
import { format } from "date-fns";
import TribePageClient from "@/components/tribes/TribePageClient";
import {
  processGameSessions,
  processMembersWithStats,
} from "@/utils/tribesProcessing";
import {
  getDailyPlayerStats,
  getMonthlyPlayerStats,
  getRollingPlayerStats,
  getTribeDetails,
  getTribeGameSessions,
  getTribeMemberElos,
  getTribeMembers,
} from "@/app/(account)/tribe/[id]/action";
import { getTribeMembership } from "@/utils/auth";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import TribeLoading from "./loading";

// Interfaces & Types
interface TribeDetailsInterface {
  group: SelectGroup;
  profile: SelectProfile | null;
}

// Formatting functions
const formatDate = (dateStr: string): string => {
  return format(new Date(dateStr), "dd MMM yyyy");
};

const TribeContent = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const tribeId = (await params).id;

  // The dashboard is members-only; everyone else gets the public page
  if (!(await getTribeMembership(tribeId))) {
    redirect(`/tribes/${tribeId}`);
  }

  // Fetch user and tribe data in parallel for better performance
  const [
    user,
    tribeMembers,
    tribeDetailsArray,
    gameLogsRaw,
    rollingStats,
    dailyPlayerStats,
    monthlyPlayerStats,
    memberElos,
  ] = await Promise.all([
    fetchUser(),
    getTribeMembers(tribeId),
    getTribeDetails(tribeId),
    getTribeGameSessions(tribeId),
    getRollingPlayerStats({ groupId: tribeId }),
    getDailyPlayerStats({ groupId: tribeId }),
    getMonthlyPlayerStats({ groupId: tribeId }),
    getTribeMemberElos(tribeId),
  ]);

  if (!user) {
    notFound();
  }

  const histStats = {
    rollingStats,
    dailyPlayerStats,
    monthlyPlayerStats,
    memberElos,
  };

  const tribeDetails: TribeDetailsInterface = tribeDetailsArray[0];
  if (!tribeDetails) {
    notFound();
  }

  // Process game sessions
  const sessions = processGameSessions(gameLogsRaw);

  // User role
  const userMembership = tribeMembers.find(
    (tribeMember) => tribeMember.profileGroup.profileId === user.id,
  );
  const roleId = userMembership?.profileGroup.roleId || 0;
  const isSuperAdmin = roleId === 1;
  const isAdmin = roleId === 2;

  // Get tribe admins
  const tribeAdmins = tribeMembers
    .filter((tribeMember) => tribeMember.profileGroup.roleId === 1)
    .map((admin) => ({
      profileGroup: {
        id: admin.profileGroup.id,
        profileId: admin.profileGroup.profileId,
        groupId: admin.profileGroup.groupId,
        roleId: admin.profileGroup.roleId,
      },
      profile: admin.profile
        ? {
            id: admin.profile.id,
            username: admin.profile.username,
            firstName: admin.profile.firstName,
            lastName: admin.profile.lastName,
            image: admin.profile.image,
          }
        : null,
    }));

  // Process members with stats
  const membersWithStats = processMembersWithStats(tribeMembers, sessions);

  return (
    <TribePageClient
      tribeId={tribeId}
      tribeName={tribeDetails.group.name}
      tribeImage={tribeDetails.group.image!}
      tribeDescription={tribeDetails.group.description || "No description"}
      dateFormed={formatDate(tribeDetails.group.dateCreated)}
      memberCount={tribeMembers.length}
      gamesPlayed={sessions.length}
      creatorUsername={tribeDetails.profile?.username || "Unknown"}
      admins={tribeAdmins}
      isSuperAdmin={isSuperAdmin}
      isAdmin={isAdmin}
      userId={user.id}
      members={membersWithStats}
      sessions={sessions}
      histStats={histStats}
    />
  );
};

const Page = ({ params }: { params: Promise<{ id: string }> }) => {
  return (
    <Suspense fallback={<TribeLoading />}>
      <TribeContent params={params} />
    </Suspense>
  );
};

export default Page;
