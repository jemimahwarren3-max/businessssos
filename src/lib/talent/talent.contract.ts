import { z } from "zod";
import { formatMoney } from "@/lib/format";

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
  rating: z.coerce.number().int().min(0).max(5).catch(0).default(0),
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
      rating_average: z.coerce.number().nullable().default(null),
      rating_count: z.coerce.number().default(0),
      from_price: z.coerce.number().nullable().default(null),
      currency: z.string().nullable().default(null),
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

// Phase 2: services, bookings, quotes, messages, reviews and reports.

export const PRICING_TYPES = [
  "fixed",
  "hourly",
  "per_session",
  "per_event",
  "per_person",
  "per_project",
  "quote",
] as const;
export type PricingType = (typeof PRICING_TYPES)[number];

export const PRICING_SUFFIX: Record<PricingType, string> = {
  fixed: "",
  hourly: " an hour",
  per_session: " a session",
  per_event: " an event",
  per_person: " a person",
  per_project: " a project",
  quote: "",
};

export const PRICING_LABEL: Record<PricingType, string> = {
  fixed: "Fixed price",
  hourly: "Per hour",
  per_session: "Per session",
  per_event: "Per event",
  per_person: "Per person",
  per_project: "Per project",
  quote: "Price on request",
};

export function formatTalentPrice(
  price: number | null,
  currency: string | null,
  pricingType: PricingType,
): string {
  if (pricingType === "quote" || price === null || price <= 0) return "Price on request";
  return `${formatMoney(price, currency || "USD")}${PRICING_SUFFIX[pricingType]}`;
}

export const publicServiceSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string(),
  price: z.coerce.number().nullable(),
  currency: z.string().nullable(),
  duration_minutes: z.coerce.number().nullable(),
  pricing_type: z.enum(PRICING_TYPES),
  requires_booking: z.boolean(),
  image_url: z.string().nullable(),
});
export type PublicService = z.infer<typeof publicServiceSchema>;

export const publicReviewsSchema = z.object({
  count: z.coerce.number(),
  average: z.coerce.number().nullable(),
  items: z.array(
    z.object({
      id: z.string().uuid(),
      rating: z.coerce.number(),
      body: z.string(),
      display_name: z.string(),
      created_at: z.string(),
    }),
  ),
});
export type PublicReviews = z.infer<typeof publicReviewsSchema>;

const phoneSchema = z
  .string()
  .trim()
  .max(30)
  .refine((v) => v.replace(/\D/g, "").length >= 7, "Enter a phone number they can reach you on.");
const nameSchema = z.string().trim().min(2, "Enter your name.").max(80);
const adultSchema = z.literal(true, {
  errorMap: () => ({ message: "Confirm that you are 18 or older." }),
});

export const bookingRequestSchema = z.object({
  slug: z.string().trim().toLowerCase().max(60),
  serviceId: z.string().uuid(),
  startsAt: z.string().datetime({ offset: true }),
  name: nameSchema,
  phone: phoneSchema,
  notes: z.string().trim().max(1000).default(""),
  adultConfirmed: adultSchema,
});
export type BookingRequestInput = z.infer<typeof bookingRequestSchema>;

export const QUOTE_MAX_TALENTS = 5;

export const quoteRequestSchema = z.object({
  slugs: z
    .array(z.string().trim().toLowerCase().max(60))
    .min(1, "Choose at least one person.")
    .max(QUOTE_MAX_TALENTS, `You can ask up to ${QUOTE_MAX_TALENTS} people at once.`),
  serviceId: z.string().uuid().nullable().default(null),
  name: nameSchema,
  phone: phoneSchema,
  description: z.string().trim().min(10, "Describe what you need in a sentence or two.").max(2000),
  preferredDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  adultConfirmed: adultSchema,
});
export type QuoteRequestInput = z.infer<typeof quoteRequestSchema>;

export const BOOKING_STATUS_LABEL: Record<string, string> = {
  pending: "Waiting for reply",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "Missed",
};

export const myRequestsSchema = z.object({
  bookings: z.array(
    z.object({
      id: z.string().uuid(),
      status: z.string(),
      starts_at: z.string(),
      ends_at: z.string().nullable(),
      service_name: z.string(),
      talent_name: z.string(),
      talent_slug: z.string().nullable(),
      conversation_id: z.string().uuid().nullable(),
      review: z.object({ rating: z.coerce.number(), body: z.string() }).nullable(),
    }),
  ),
  quotes: z.array(
    z.object({
      id: z.string().uuid(),
      status: z.string(),
      created_at: z.string(),
      preferred_date: z.string().nullable(),
      description: z.string().nullable(),
      service_name: z.string().nullable(),
      talent_name: z.string(),
      talent_slug: z.string().nullable(),
      broadcast_id: z.string().uuid().nullable(),
      conversation_id: z.string().uuid().nullable(),
    }),
  ),
});
export type MyRequests = z.infer<typeof myRequestsSchema>;

export const reviewInputSchema = z.object({
  bookingId: z.string().uuid(),
  rating: z.coerce.number().int().min(1, "Choose a rating.").max(5),
  body: z.string().trim().min(10, "Write at least a sentence.").max(1500),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

export const conversationSummarySchema = z.object({
  id: z.string().uuid(),
  subject_kind: z.enum(["booking", "quote", "custom_order", "proposal", "application"]),
  subject_label: z.string(),
  other_name: z.string(),
  last_message_at: z.string(),
  last_message: z.string().nullable(),
  unread: z.boolean(),
  closed: z.boolean(),
});
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;

export const conversationSchema = z.object({
  id: z.string().uuid(),
  my_side: z.enum(["business", "customer"]),
  business_id: z.string().uuid(),
  subject_kind: z.enum(["booking", "quote", "custom_order", "proposal", "application"]),
  subject_id: z.string().uuid(),
  subject_label: z.string(),
  customer_name: z.string(),
  talent_name: z.string(),
  talent_slug: z.string().nullable(),
  blocked_by_me: z.boolean(),
  blocked_by_them: z.boolean(),
  messages: z.array(
    z.object({
      id: z.string().uuid(),
      side: z.enum(["business", "customer", "system"]),
      body: z.string(),
      created_at: z.string(),
    }),
  ),
});
export type Conversation = z.infer<typeof conversationSchema>;

export const messageInputSchema = z.object({
  conversationId: z.string().uuid(),
  body: z.string().trim().min(1, "Write a message.").max(2000),
});

export const REPORT_REASONS = [
  "spam",
  "scam",
  "abuse",
  "inappropriate",
  "impersonation",
  "other",
] as const;
export const REPORT_REASON_LABEL: Record<(typeof REPORT_REASONS)[number], string> = {
  spam: "Spam",
  scam: "Scam or fraud",
  abuse: "Abuse or harassment",
  inappropriate: "Inappropriate content",
  impersonation: "Pretending to be someone else",
  other: "Something else",
};

export const reportInputSchema = z.object({
  targetKind: z.enum(["profile", "conversation", "project", "organisation", "opportunity"]),
  targetId: z.string().uuid(),
  reason: z.enum(REPORT_REASONS),
  detail: z.string().trim().max(1000).default(""),
});
export type ReportInput = z.infer<typeof reportInputSchema>;

export const adminReportSchema = z.object({
  id: z.string().uuid(),
  target_kind: z.enum(["profile", "conversation", "project", "organisation", "opportunity"]),
  target_id: z.string().uuid(),
  business_id: z.string().uuid().nullable(),
  business_name: z.string().nullable(),
  talent_slug: z.string().nullable(),
  reason: z.enum(REPORT_REASONS),
  detail: z.string().nullable(),
  status: z.enum(["open", "resolved", "dismissed"]),
  admin_note: z.string().nullable(),
  created_at: z.string(),
});
export type AdminReport = z.infer<typeof adminReportSchema>;

export const adminReviewSchema = z.object({
  id: z.string().uuid(),
  business_id: z.string().uuid(),
  talent_name: z.string(),
  talent_slug: z.string().nullable(),
  rating: z.coerce.number(),
  body: z.string(),
  display_name: z.string(),
  status: z.enum(["published", "hidden"]),
  created_at: z.string(),
});
export type AdminReview = z.infer<typeof adminReviewSchema>;

export const SUBJECT_KIND_LABEL: Record<
  "booking" | "quote" | "custom_order" | "proposal" | "application",
  string
> = {
  booking: "Booking",
  quote: "Quote request",
  custom_order: "Custom order",
  proposal: "Project proposal",
  application: "Opportunity application",
};

// Phase 3: products and custom orders on talent profiles.

export const talentProductSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  imageUrl: z.string().nullable(),
  price: z.coerce.number(),
  currency: z.string(),
  available: z.boolean(),
});
export type TalentProduct = z.infer<typeof talentProductSchema>;

export const FULFILMENT_CHOICES = ["pickup", "delivery", "either"] as const;
export const FULFILMENT_CHOICE_LABEL: Record<(typeof FULFILMENT_CHOICES)[number], string> = {
  pickup: "I will collect",
  delivery: "Deliver to me",
  either: "Either is fine",
};

export const customOrderRequestSchema = z.object({
  slug: z.string().trim().toLowerCase().max(60),
  productId: z.string().uuid().nullable().default(null),
  name: nameSchema,
  phone: phoneSchema,
  description: z
    .string()
    .trim()
    .min(10, "Describe what you would like made in a sentence or two.")
    .max(2000),
  neededBy: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  fulfilment: z.enum(FULFILMENT_CHOICES),
  adultConfirmed: adultSchema,
});
export type CustomOrderRequestInput = z.infer<typeof customOrderRequestSchema>;

export const customOrderResultSchema = z.object({
  order_id: z.string().uuid(),
  conversation_id: z.string().uuid(),
});

export const CUSTOM_ORDER_STATUSES = [
  "requested",
  "quoted",
  "accepted",
  "in_progress",
  "ready",
  "completed",
  "declined",
  "cancelled",
] as const;
export type CustomOrderStatus = (typeof CUSTOM_ORDER_STATUSES)[number];

export const CUSTOM_ORDER_STATUS_LABEL: Record<CustomOrderStatus, string> = {
  requested: "Waiting for a price",
  quoted: "Price sent",
  accepted: "Accepted",
  in_progress: "Being made",
  ready: "Ready",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

const customOrderBase = {
  id: z.string().uuid(),
  status: z.enum(CUSTOM_ORDER_STATUSES),
  created_at: z.string(),
  product_name: z.string().nullable(),
  description: z.string(),
  needed_by: z.string().nullable(),
  fulfilment: z.enum(FULFILMENT_CHOICES),
  quoted_price: z.coerce.number().nullable(),
  currency: z.string().nullable(),
  quote_note: z.string().nullable(),
  payment_status: z.enum(["unpaid", "paid"]),
  conversation_id: z.string().uuid().nullable(),
};

export const myCustomOrdersSchema = z.array(
  z.object({
    ...customOrderBase,
    talent_name: z.string(),
    talent_slug: z.string().nullable(),
  }),
);
export type MyCustomOrders = z.infer<typeof myCustomOrdersSchema>;

export const sellerCustomOrdersSchema = z.array(
  z.object({
    ...customOrderBase,
    customer_name: z.string(),
    customer_phone: z.string(),
    payment_recorded_at: z.string().nullable(),
  }),
);
export type SellerCustomOrders = z.infer<typeof sellerCustomOrdersSchema>;

export const customOrderQuoteSchema = z.object({
  businessId: z.string().uuid(),
  orderId: z.string().uuid(),
  price: z.coerce.number().positive("Enter a price above zero.").max(100000000),
  note: z.string().trim().max(500).default(""),
});

export const SELLER_CUSTOM_ORDER_STEPS = [
  "declined",
  "in_progress",
  "ready",
  "completed",
  "cancelled",
] as const;

export const customOrderStatusInputSchema = z.object({
  businessId: z.string().uuid(),
  orderId: z.string().uuid(),
  status: z.enum(SELLER_CUSTOM_ORDER_STEPS),
});

export const customOrderPaymentSchema = z.object({
  businessId: z.string().uuid(),
  orderId: z.string().uuid(),
  note: z.string().trim().max(300).default(""),
});

export const customOrderResponseSchema = z.object({
  orderId: z.string().uuid(),
  action: z.enum(["accept", "cancel"]),
});

export const myShopOrdersSchema = z.array(
  z.object({
    reference: z.string(),
    store_slug: z.string(),
    store_name: z.string(),
    fulfilment_status: z.string(),
    payment_status: z.string(),
    fulfilment_method: z.string(),
    total: z.coerce.number(),
    currency: z.string(),
    created_at: z.string(),
  }),
);
export type MyShopOrders = z.infer<typeof myShopOrdersSchema>;

// Phase 4: freelance projects and proposals. Budgets are a guide; money is
// agreed and paid directly between the two sides.

export const PROJECT_CURRENCIES = ["USD", "ZiG", "ZAR", "BWP"] as const;
export const PROJECT_STATUSES = ["open", "closed", "hired", "cancelled"] as const;
export const PROJECT_STATUS_LABEL: Record<(typeof PROJECT_STATUSES)[number], string> = {
  open: "Taking proposals",
  closed: "Closed",
  hired: "Someone was hired",
  cancelled: "Cancelled",
};
export const PROPOSAL_STATUSES = [
  "submitted",
  "shortlisted",
  "declined",
  "hired",
  "withdrawn",
] as const;
export const PROPOSAL_STATUS_LABEL: Record<(typeof PROPOSAL_STATUSES)[number], string> = {
  submitted: "Sent",
  shortlisted: "Shortlisted",
  declined: "Not chosen",
  hired: "Hired",
  withdrawn: "Withdrawn",
};
export const PROJECT_PAGE_SIZE = 24;

const money = z.coerce.number().nullable();

export const publicProjectSchema = z.object({
  id: z.string(),
  organisation_name: z.string(),
  title: z.string(),
  description: z.string(),
  category_slug: z.string().nullable(),
  category_name: z.string().nullable(),
  city: z.string(),
  work_mode: z.enum(WORK_MODES),
  budget_min: money,
  budget_max: money,
  currency: z.string(),
  apply_by: z.string().nullable(),
  starts_on: z.string().nullable(),
  status: z.enum(PROJECT_STATUSES),
  created_at: z.string(),
  proposal_count: z.coerce.number(),
});
export type PublicProject = z.infer<typeof publicProjectSchema>;

export const projectListSchema = z.object({
  total: z.coerce.number(),
  projects: z.array(publicProjectSchema),
});
export type ProjectList = z.infer<typeof projectListSchema>;

export const projectDetailSchema = publicProjectSchema.extend({
  accepting: z.boolean(),
  is_owner: z.boolean(),
  my_proposals: z.array(
    z.object({
      business_id: z.string(),
      status: z.enum(PROPOSAL_STATUSES),
      proposal_id: z.string(),
    }),
  ),
});
export type ProjectDetail = z.infer<typeof projectDetailSchema>;

export const projectsSearchSchema = z.object({
  q: z.string().trim().max(80).catch("").default(""),
  category: z.string().trim().max(60).catch("").default(""),
  mode: z
    .enum(["", ...WORK_MODES])
    .catch("")
    .default(""),
  page: z.coerce.number().int().min(1).max(100).catch(1).default(1),
});
export type ProjectsSearch = z.infer<typeof projectsSearchSchema>;

const optionalMoney = z
  .union([z.literal(""), z.null(), z.undefined(), z.coerce.number().positive().max(100000000)])
  .transform((value) => (typeof value === "number" ? Math.round(value * 100) / 100 : null));
const optionalDate = z
  .union([z.literal(""), z.null(), z.undefined(), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
  .transform((value) => (value ? value : null));

export const projectInputSchema = z
  .object({
    projectId: z.string().uuid().nullable().default(null),
    organisationName: z.string().trim().max(120).default(""),
    title: z.string().trim().min(5, "Give the project a short title.").max(120),
    description: z.string().trim().min(30, "Describe the work in a few sentences.").max(4000),
    categorySlug: z.string().trim().max(60).default(""),
    city: z.string().trim().max(80).default(""),
    workMode: z.enum(WORK_MODES),
    budgetMin: optionalMoney,
    budgetMax: optionalMoney,
    currency: z.enum(PROJECT_CURRENCIES),
    applyBy: optionalDate,
    startsOn: optionalDate,
    adultConfirmed: z.literal(true, {
      errorMap: () => ({ message: "Confirm you are 18 or older to post a project." }),
    }),
  })
  .refine(
    (value) =>
      value.budgetMin === null || value.budgetMax === null || value.budgetMax >= value.budgetMin,
    { message: "The top of the budget must be at least the bottom.", path: ["budgetMax"] },
  );
export type ProjectInput = z.input<typeof projectInputSchema>;
export type ProjectInputParsed = z.output<typeof projectInputSchema>;

export const projectStatusInputSchema = z.object({
  projectId: z.string().uuid(),
  status: z.enum(["open", "closed", "cancelled"]),
});

export const proposalInputSchema = z.object({
  projectId: z.string().uuid(),
  businessId: z.string().uuid(),
  message: z
    .string()
    .trim()
    .min(30, "Write a few sentences about how you would do the work.")
    .max(3000),
  price: optionalMoney,
  timeline: z.string().trim().max(200).default(""),
});
export type ProposalInput = z.input<typeof proposalInputSchema>;

export const proposalResultSchema = z.object({
  proposal_id: z.string(),
  conversation_id: z.string(),
});

export const proposalDecisionSchema = z.object({
  proposalId: z.string().uuid(),
  status: z.enum(["shortlisted", "declined", "hired"]),
});

export const ownerProjectSchema = publicProjectSchema.extend({
  hidden: z.boolean(),
  proposals: z.array(
    z.object({
      id: z.string(),
      status: z.enum(PROPOSAL_STATUSES),
      message: z.string(),
      price: money,
      timeline: z.string(),
      created_at: z.string(),
      talent_name: z.string(),
      talent_slug: z.string().nullable(),
      conversation_id: z.string().nullable(),
    }),
  ),
});
export const myProjectsSchema = z.array(ownerProjectSchema);
export type MyProjects = z.infer<typeof myProjectsSchema>;

export const myProposalsSchema = z.array(
  z.object({
    id: z.string(),
    status: z.enum(PROPOSAL_STATUSES),
    price: money,
    timeline: z.string(),
    created_at: z.string(),
    project_id: z.string(),
    project_title: z.string(),
    organisation_name: z.string(),
    currency: z.string(),
    project_status: z.enum(PROJECT_STATUSES),
    conversation_id: z.string().nullable(),
  }),
);
export type MyProposals = z.infer<typeof myProposalsSchema>;

export function formatBudget(min: number | null, max: number | null, currency: string): string {
  const fmt = (value: number) => formatMoney(value, currency);
  if (min !== null && max !== null) return min === max ? fmt(min) : `${fmt(min)} to ${fmt(max)}`;
  if (min !== null) return `From ${fmt(min)}`;
  if (max !== null) return `Up to ${fmt(max)}`;
  return "Budget open to proposals";
}

export function projectsSearch(patch: Partial<ProjectsSearch> = {}): ProjectsSearch {
  return { ...projectsSearchSchema.parse({}), ...patch };
}
