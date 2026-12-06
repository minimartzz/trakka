import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { and, eq } from "drizzle-orm";
import { groupTable } from "@/db/schema/group";
import { profileTable } from "@/db/schema/profile";
import { db } from "@/utils/db";
import { absoluteUrl, SITE_URL } from "@/lib/seo";

// Public, non-anonymous players and public tribes: the pages that are indexed
async function getPublicPages() {
  "use cache";
  cacheLife("hours");
  const [players, tribes] = await Promise.all([
    db
      .select({ username: profileTable.username })
      .from(profileTable)
      .where(
        and(eq(profileTable.isPublic, true), eq(profileTable.isAnonymous, false)),
      ),
    db
      .select({ id: groupTable.id })
      .from(groupTable)
      .where(eq(groupTable.isPublic, true)),
  ]);
  return { players, tribes };
}

/**
 * Only publicly-crawlable routes belong here. Authenticated surfaces
 * (dashboard, tribe, session, account) are per-user and gated, so they are
 * deliberately excluded and disallowed in robots.ts.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { players, tribes } = await getPublicPages();
  return [
    {
      url: SITE_URL,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/faq`,
      changeFrequency: "yearly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/login`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    ...players.map(({ username }) => ({
      url: absoluteUrl(`/player/${username}`),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...tribes.map(({ id }) => ({
      url: absoluteUrl(`/tribes/${id}`),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];
}
