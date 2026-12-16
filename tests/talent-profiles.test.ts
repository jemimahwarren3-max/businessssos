import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  discoverSearch,
  discoverSearchSchema,
  portfolioItemInputSchema,
  profileCompleteness,
  slugifyTalentName,
  talentProfileInputSchema,
  adminVerificationInputSchema,
} from "@/lib/talent/talent.contract";

const migration = (name: string) =>
  readFileSync(join(process.cwd(), "supabase/migrations", name), "utf8");

const baseProfile = {
  businessId: "11111111-1111-4111-8111-111111111111",
  slug: "tanaka-photo",
  displayName: "Tanaka Moyo",
  headline: "Wedding photographer",
  bio: "",
  city: "Gweru",
  country: "Zimbabwe",
  serviceArea: "",
  workMode: "both" as const,
  yearsExperience: null,
  languages: [],
  availability: "available" as const,
  socialLinks: {},
  avatarUrl: "",
  coverUrl: "",
  categorySlugs: ["photo-video"],
  skills: ["lighting"],
  adultConfirmed: true,
  isPublished: true,
};

describe("talent profile input", () => {
  it("accepts a valid profile and lowercases the link", () => {
    const parsed = talentProfileInputSchema.parse({ ...baseProfile, slug: " Tanaka-Photo " });
    expect(parsed.slug).toBe("tanaka-photo");
  });

  it("rejects bad links, too many categories and plain http social links", () => {
    expect(talentProfileInputSchema.safeParse({ ...baseProfile, slug: "a" }).success).toBe(false);
    expect(
      talentProfileInputSchema.safeParse({
        ...baseProfile,
        categorySlugs: ["a", "b", "c", "d", "e", "f"],
      }).success,
    ).toBe(false);
    expect(
      talentProfileInputSchema.safeParse({
        ...baseProfile,
        socialLinks: { instagram: "http://instagram.com/x" },
      }).success,
    ).toBe(false);
  });

  it("makes a link from a display name", () => {
    expect(slugifyTalentName("Ruvimbo Chikwanha Designs")).toBe("ruvimbo-chikwanha-designs");
    expect(slugifyTalentName("Zoë Café")).toBe("zoe-cafe");
    expect(slugifyTalentName("!!")).toBe("");
  });

  it("needs a picture or an https link for each piece of work", () => {
    expect(
      portfolioItemInputSchema.safeParse({
        businessId: baseProfile.businessId,
        kind: "project",
        title: "Brand refresh",
        description: "",
        mediaUrl: "",
        linkUrl: "",
      }).success,
    ).toBe(false);
  });

  it("counts what is missing from a profile honestly", () => {
    const empty = profileCompleteness(null);
    expect(empty.done).toBe(0);
    expect(empty.missing).toContain("a profile photo");
  });
});

describe("discover search", () => {
  it("falls back to safe defaults for junk in the address", () => {
    const parsed = discoverSearchSchema.parse({ mode: "teleport", page: "-4", q: 7 });
    expect(parsed.mode).toBe("");
    expect(parsed.page).toBe(1);
    expect(parsed.q).toBe("");
  });

  it("builds full search params for links", () => {
    expect(discoverSearch({ category: "design" })).toEqual({
      q: "",
      category: "design",
      city: "",
      mode: "",
      verified: false,
      rating: 0,
      page: 1,
    });
  });
});

describe("admin badges", () => {
  it("require a note about what was checked", () => {
    expect(
      adminVerificationInputSchema.safeParse({
        businessId: baseProfile.businessId,
        kind: "identity",
        verified: true,
        note: "ok",
      }).success,
    ).toBe(false);
  });
});

describe("talent migrations", () => {
  const profiles = migration("20261216100000_talent_profiles.sql");
  const discovery = migration("20261216101000_talent_discovery.sql");

  it("keep row level security on and block direct writes", () => {
    for (const table of [
      "talent_profiles",
      "talent_profile_categories",
      "talent_skills",
      "portfolio_items",
      "talent_achievements",
      "talent_verifications",
    ]) {
      expect(profiles).toContain(`alter table public.${table} enable row level security`);
    }
    expect(profiles).not.toMatch(/disable row level security/i);
    expect(profiles).not.toMatch(/drop table/i);
    expect(profiles).not.toMatch(/grant (insert|update|delete)/i);
  });

  it("keep admin badge tools away from signed-in users", () => {
    expect(profiles).toMatch(
      /revoke all on function public\.admin_set_talent_verification\(uuid, text, boolean, text, uuid\)\s+from public, anon, authenticated/,
    );
  });

  it("require adult confirmation before a profile is public", () => {
    expect(profiles).toContain("adult_confirmed_at");
    expect(profiles).toContain("Confirm you are 18 or older");
  });

  it("let visitors search without ranking by invented popularity", () => {
    expect(discovery).toMatch(/grant execute on function public\.search_talent/);
    const code = discovery.replace(/--.*$/gm, "");
    expect(code).not.toMatch(/popular|rating|views/i);
  });
});

describe("talent copy", () => {
  it("uses no em dashes", () => {
    const files = [
      "src/routes/discover.tsx",
      "src/routes/talent.$slug.tsx",
      "src/routes/_authenticated/profile.tsx",
      "src/routes/admin/talent.tsx",
      "src/components/talent/talent-search-box.tsx",
      ...readdirSync(join(process.cwd(), "src/lib/talent")).map((f) => `src/lib/talent/${f}`),
    ];
    for (const file of files) {
      expect(readFileSync(join(process.cwd(), file), "utf8"), file).not.toContain("—");
    }
  });
});
