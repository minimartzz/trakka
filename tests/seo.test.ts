import { describe, expect, it } from "vitest";
import { jsonLd, playerSchema, tribeSchema, SITE_URL } from "@/lib/seo";

describe("jsonLd", () => {
  it("escapes < so user text cannot close the script tag", () => {
    const out = jsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({
      name: "</script><script>alert(1)</script>",
    });
  });
});

describe("playerSchema", () => {
  it("describes the player as a Person on a ProfilePage", () => {
    const schema = playerSchema({
      firstName: "Ada",
      lastName: "Lovelace",
      username: "ada",
      image: "https://img/ada.png",
    });
    expect(schema).toEqual({
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url: `${SITE_URL}/player/ada`,
      mainEntity: {
        "@type": "Person",
        name: "Ada Lovelace",
        alternateName: "ada",
        identifier: "ada",
        url: `${SITE_URL}/player/ada`,
        image: "https://img/ada.png",
      },
    });
  });

  it("makes a relative image absolute", () => {
    const schema = playerSchema({
      firstName: "Ada",
      lastName: "Lovelace",
      username: "ada",
      image: "/avatars/ada.png",
    });
    expect(schema.mainEntity.image).toBe(`${SITE_URL}/avatars/ada.png`);
  });

  it("leaves out an empty image", () => {
    const schema = playerSchema({
      firstName: "Ada",
      lastName: "Lovelace",
      username: "ada",
      image: "",
    });
    expect(schema.mainEntity).not.toHaveProperty("image");
  });
});

describe("tribeSchema", () => {
  it("describes the tribe as an Organization on a ProfilePage", () => {
    const schema = tribeSchema({
      id: "abc",
      name: "Meeple Mob",
      description: "Friday nights",
      image: "https://img/t.png",
      dateCreated: "2025-01-02",
    });
    expect(schema).toEqual({
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url: `${SITE_URL}/tribes/abc`,
      mainEntity: {
        "@type": "Organization",
        name: "Meeple Mob",
        url: `${SITE_URL}/tribes/abc`,
        description: "Friday nights",
        image: "https://img/t.png",
        foundingDate: "2025-01-02",
      },
    });
  });

  it("leaves out a missing description and image", () => {
    const schema = tribeSchema({
      id: "abc",
      name: "Meeple Mob",
      description: null,
      image: null,
      dateCreated: "2025-01-02",
    });
    expect(schema.mainEntity).not.toHaveProperty("description");
    expect(schema.mainEntity).not.toHaveProperty("image");
  });
});
