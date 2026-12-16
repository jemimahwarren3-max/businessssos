import { z } from "zod";

export const WORK_MODES = ["in_person", "remote", "both"] as const;
export const AVAILABILITY = ["available", "busy", "unavailable"] as const;
export const PORTFOLIO_KINDS = ["image", "video", "document", "project"] as const;
export const VERIFICATION_KINDS = [
  "identity",
  "education",
  "credentials",
  "portfolio",
  "business",
  "references",
] as const;

export const WORK_MODE_LABEL: Record<(typeof WORK_MODES)[number], string> = {
  in_person: "In person",
  remote: "Remote",
  both: "In person or remote",
};

export const AVAILABILITY_LABEL: Record<(typeof AVAILABILITY)[number], string> = {
  available: "Available for work",
  busy: "Busy, taking few bookings",
  unavailable: "Not taking work right now",
};

/** What each badge says was checked. Shown next to the badge so it never implies more. */
export const VERIFICATION_LABEL: Record<(typeof VERIFICATION_KINDS)[number], string> = {
  identity: "Identity checked",
  education: "Education checked",
  credentials: "Credentials checked",
  portfolio: "Portfolio reviewed",
  business: "Business registration checked",
  references: "References checked",
};

export const SOCIAL_KEYS = [
  "website",
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "linkedin",
  "x",
] as const;

export const TALENT_SLUG_PATTERN = /^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$/;

const httpsUrl = z
  .string()
  .trim()
  .max(600)
  .refine(
    (value) => value === "" || /^https:\/\/\S+$/.test(value),
    "Use a link that starts with https://",
  );

export function slugifyTalentName(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug.length >= 3 ? slug : "";
}

export const talentProfileInputSchema = z.object({
  businessId: z.string().uuid(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(TALENT_SLUG_PATTERN, "Use 3 to 60 lowercase letters, numbers or dashes for your link."),
  displayName: z.string().trim().min(2, "Enter the name people know you by.").max(80),
  headline: z.string().trim().max(120),
  bio: z.string().trim().max(2000),
  city: z.string().trim().max(80),
  country: z.string().trim().min(2).max(60),
  serviceArea: z.string().trim().max(160),
  workMode: z.enum(WORK_MODES),
  yearsExperience: z.coerce.number().int().min(0).max(80).nullable(),
  languages: z.array(z.string().trim().min(2).max(30)).max(10),
  availability: z.enum(AVAILABILITY),
  socialLinks: z.record(z.enum(SOCIAL_KEYS), httpsUrl),
  avatarUrl: httpsUrl,
  coverUrl: httpsUrl,
  categorySlugs: z.array(z.string().trim().max(80)).max(5, "Choose up to 5 categories."),
  skills: z.array(z.string().trim().min(2).max(40)).max(20, "Add up to 20 skills."),
  adultConfirmed: z.boolean(),
  isPublished: z.boolean(),
});
export type TalentProfileInput = z.infer<typeof talentProfileInputSchema>;

export const portfolioItemInputSchema = z
  .object({
    businessId: z.string().uuid(),
    id: z.string().uuid().optional(),
    kind: z.enum(PORTFOLIO_KINDS),
    title: z.string().trim().min(2, "Give this piece a title.").max(100),
    description: z.string().trim().max(600),
    mediaUrl: httpsUrl,
    linkUrl: httpsUrl,
    sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .refine((item) => item.mediaUrl !== "" || item.linkUrl !== "", {
    message: "Add a photo or a link for this piece of work.",
  });
export type PortfolioItemInput = z.infer<typeof portfolioItemInputSchema>;

export const achievementInputSchema = z.object({
  businessId: z.string().uuid(),
  id: z.string().uuid().optional(),
  title: z.string().trim().min(2, "Give this achievement a title.").max(120),
  issuer: z.string().trim().max(120),
  year: z.coerce.number().int().min(1950).max(2100).nullable(),
  description: z.string().trim().max(400),
});
export type AchievementInput = z.infer<typeof achievementInputSchema>;

const categoryRef = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  parent_slug: z.string().nullable(),
  parent_name: z.string().nullable(),
});

export const talentProfileSchema = z.object({
  business_id: z.string(),
  slug: z.string(),
  display_name: z.string(),
  headline: z.string(),
  bio: z.string(),
  city: z.string(),
  country: z.string(),
  service_area: z.string(),
  work_mode: z.enum(WORK_MODES),
  years_experience: z.number().nullable(),
  languages: z.array(z.string()),
  availability: z.enum(AVAILABILITY),
  social_links: z.record(z.string(), z.string()).catch({}),
  avatar_url: z.string().nullable(),
  cover_url: z.string().nullable(),
  is_published: z.boolean(),
  published_at: z.string().nullable(),
  adult_confirmed: z.boolean(),
  categories: z.array(categoryRef),
  skills: z.array(z.string()),
  portfolio: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(PORTFOLIO_KINDS),
      title: z.string(),
      description: z.string(),
      media_url: z.string().nullable(),
      link_url: z.string().nullable(),
      sort_order: z.number(),
    }),
  ),
  achievements: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      issuer: z.string(),
      year: z.number().nullable(),
      description: z.string(),
    }),
  ),
  verifications: z.array(z.object({ kind: z.enum(VERIFICATION_KINDS), verified_at: z.string() })),
  storefront_slug: z.string().nullable(),
});
export type TalentProfile = z.infer<typeof talentProfileSchema>;

/** A profile counts as complete when a customer could judge it without asking. */
export function profileCompleteness(profile: TalentProfile | null): {
  done: number;
  total: number;
  missing: string[];
} {
  const checks: Array<[boolean, string]> = [
    [Boolean(profile?.headline), "a headline"],
    [(profile?.bio.length ?? 0) >= 80, "a bio of at least a few sentences"],
    [Boolean(profile?.city), "your city"],
    [(profile?.categories.length ?? 0) > 0, "a category"],
    [(profile?.skills.length ?? 0) >= 3, "at least 3 skills"],
    [Boolean(profile?.avatar_url), "a profile photo"],
    [(profile?.portfolio.length ?? 0) >= 3, "at least 3 pieces of work"],
  ];
  return {
    done: checks.filter(([ok]) => ok).length,
    total: checks.length,
    missing: checks.filter(([ok]) => !ok).map(([, label]) => label),
  };
}

export const DISCOVER_PAGE_SIZE = 24;

export const discoverSearchSchema = z.object({
  q: z.string().trim().max(80).catch("").default(""),
  category: z.string().trim().max(80).catch("").default(""),
  city: z.string().trim().max(80).catch("").default(""),
  mode: z
    .enum(["", ...WORK_MODES])
    .catch("")
    .default(""),
  verified: z.coerce.boolean().catch(false).default(false),
  page: z.coerce.number().int().min(1).max(80).catch(1).default(1),
});
export type DiscoverSearch = z.infer<typeof discoverSearchSchema>;

export const discoverResultSchema = z.object({
  total: z.coerce.number(),
  results: z.array(
    z.object({
      slug: z.string(),
      display_name: z.string(),
      headline: z.string(),
      city: z.string(),
      work_mode: z.enum(WORK_MODES),
      availability: z.enum(AVAILABILITY),
      avatar_url: z.string().nullable(),
      cover_image: z.string().nullable(),
      category: z.string().nullable(),
      verified_count: z.coerce.number(),
    }),
  ),
});
export type DiscoverResult = z.infer<typeof discoverResultSchema>;

/** Full Discover search params for a link, with the given filters set. */
export function discoverSearch(patch: Partial<DiscoverSearch> = {}): DiscoverSearch {
  return { ...discoverSearchSchema.parse({}), ...patch };
}

export const adminTalentRowSchema = z.object({
  business_id: z.string().uuid(),
  slug: z.string(),
  display_name: z.string(),
  headline: z.string(),
  city: z.string(),
  is_published: z.boolean(),
  updated_at: z.string(),
  portfolio_count: z.coerce.number(),
  verifications: z.array(z.enum(VERIFICATION_KINDS)),
});
export type AdminTalentRow = z.infer<typeof adminTalentRowSchema>;

export const adminVerificationInputSchema = z.object({
  businessId: z.string().uuid(),
  kind: z.enum(VERIFICATION_KINDS),
  verified: z.boolean(),
  note: z.string().trim().min(4, "Write down what you checked.").max(500),
});
export type AdminVerificationInput = z.infer<typeof adminVerificationInputSchema>;
