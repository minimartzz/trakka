/**
 * Central SEO config. NEXT_PUBLIC_BASE_URL is the production origin (no
 * trailing slash). Every canonical, OG image, and sitemap URL is derived from it.
 */
export const SITE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? "https://trakka.co";

export const SITE_NAME = "Trakka";

/** Used as the OG/Twitter default and the homepage description. */
export const SITE_DESCRIPTION =
  "Trakka is a free board game tracker for groups. Log every session, track win rates and head-to-head records, and rank players with a single cross-game rating.";

/** Absolute URL helper - schema and metadata both require absolute URLs. */
export const absoluteUrl = (path = "/") => new URL(path, SITE_URL).toString();

/**
 * Serialises JSON-LD for a <script> tag. `<` is escaped because names and
 * descriptions are user text, and a literal "</script>" would end the tag.
 */
export const jsonLd = (schema: object) =>
  JSON.stringify(schema).replace(/</g, "\\u003c");

/** ProfilePage + Person for a public player page. */
export const playerSchema = (player: {
  firstName: string;
  lastName: string;
  username: string;
  image: string;
}) => {
  const url = absoluteUrl(`/player/${player.username}`);
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url,
    mainEntity: {
      "@type": "Person",
      name: `${player.firstName} ${player.lastName}`,
      alternateName: player.username,
      identifier: player.username,
      url,
      ...(player.image && { image: absoluteUrl(player.image) }),
    },
  };
};

/** ProfilePage + Organization for a public tribe page. */
export const tribeSchema = (tribe: {
  id: string;
  name: string;
  description: string | null;
  image: string | null;
  dateCreated: string;
}) => {
  const url = absoluteUrl(`/tribes/${tribe.id}`);
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url,
    mainEntity: {
      "@type": "Organization",
      name: tribe.name,
      url,
      ...(tribe.description && { description: tribe.description }),
      ...(tribe.image && { image: absoluteUrl(tribe.image) }),
      foundingDate: tribe.dateCreated,
    },
  };
};
