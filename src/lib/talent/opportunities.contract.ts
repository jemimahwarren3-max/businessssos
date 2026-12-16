import { z } from "zod";
import { WORK_MODES } from "./talent.contract";

// Phase 5: organisations, sponsors and opportunities. Applying is always free.
// Kwetuu never holds prize money, grants or sponsorship funds; what is offered
// is the organisation's own description and is agreed directly with them.

export const ORGANISATION_KINDS = [
  "sponsor",
  "brand",
  "ngo",
  "government",
  "school",
  "festival",
  "company",
  "other",
] as const;
export const ORGANISATION_KIND_LABEL: Record<(typeof ORGANISATION_KINDS)[number], string> = {
  sponsor: "Sponsor",
  brand: "Brand",
  ngo: "Non-profit",
  government: "Government body",
  school: "School or college",
  festival: "Festival or event",
  company: "Company",
  other: "Other",
};

export const OPPORTUNITY_KINDS = [
  "sponsorship",
  "grant",
  "competition",
  "residency",
  "brand_deal",
  "commission",
  "other",
] as const;
export const OPPORTUNITY_KIND_LABEL: Record<(typeof OPPORTUNITY_KINDS)[number], string> = {
  sponsorship: "Sponsorship",
  grant: "Grant",
  competition: "Competition",
  residency: "Residency",
  brand_deal: "Brand deal",
  commission: "Commission",
  other: "Other",
};

export const OPPORTUNITY_STATUSES = ["open", "closed", "awarded", "cancelled"] as const;
export const OPPORTUNITY_STATUS_LABEL: Record<(typeof OPPORTUNITY_STATUSES)[number], string> = {
  open: "Taking applications",
  closed: "Closed",
  awarded: "Awarded",
  cancelled: "Cancelled",
};

export const APPLICATION_STATUSES = [
  "submitted",
  "shortlisted",
  "declined",
  "selected",
  "withdrawn",
] as const;
export const APPLICATION_STATUS_LABEL: Record<(typeof APPLICATION_STATUSES)[number], string> = {
  submitted: "Sent",
  shortlisted: "Shortlisted",
  declined: "Not chosen",
  selected: "Selected",
  withdrawn: "Withdrawn",
};

export const OPPORTUNITY_PAGE_SIZE = 24;

export const FREE_TO_APPLY_NOTE =
  "Applying is always free. Kwetuu never holds prize money or funds. Never pay anyone to apply, and report any request for a fee.";

export const publicOrganisationSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  kind: z.enum(ORGANISATION_KINDS),
  about: z.string(),
  website: z.string(),
  city: z.string(),
  country: z.string(),
  verified: z.boolean(),
  verified_at: z.string().nullable(),
});
export type PublicOrganisation = z.infer<typeof publicOrganisationSchema>;

export const myOrganisationSchema = publicOrganisationSchema.extend({
  is_published: z.boolean(),
  contact_email: z.string(),
});
export type MyOrganisation = z.infer<typeof myOrganisationSchema>;

export const publicOpportunitySchema = z.object({
  id: z.string(),
  kind: z.enum(OPPORTUNITY_KINDS),
  title: z.string(),
  description: z.string(),
  eligibility: z.string(),
  offer: z.string(),
  category_slug: z.string().nullable(),
  category_name: z.string().nullable(),
  city: z.string(),
  work_mode: z.enum(WORK_MODES),
  apply_by: z.string().nullable(),
  status: z.enum(OPPORTUNITY_STATUSES),
  created_at: z.string(),
  organisation: publicOrganisationSchema,
});
export type PublicOpportunity = z.infer<typeof publicOpportunitySchema>;

export const opportunityListSchema = z.object({
  total: z.coerce.number(),
  opportunities: z.array(publicOpportunitySchema),
});
export type OpportunityList = z.infer<typeof opportunityListSchema>;

export const opportunityDetailSchema = publicOpportunitySchema.extend({
  accepting: z.boolean(),
  is_owner: z.boolean(),
  my_applications: z.array(
    z.object({
      business_id: z.string(),
      status: z.enum(APPLICATION_STATUSES),
      application_id: z.string(),
    }),
  ),
});
export type OpportunityDetail = z.infer<typeof opportunityDetailSchema>;

export const organisationPageSchema = publicOrganisationSchema.extend({
  opportunities: z.array(publicOpportunitySchema),
});
export type OrganisationPage = z.infer<typeof organisationPageSchema>;

export const opportunitiesSearchSchema = z.object({
  q: z.string().trim().max(80).catch("").default(""),
  kind: z
    .enum(["", ...OPPORTUNITY_KINDS])
    .catch("")
    .default(""),
  category: z.string().trim().max(60).catch("").default(""),
  page: z.coerce.number().int().min(1).max(100).catch(1).default(1),
});
export type OpportunitiesSearch = z.infer<typeof opportunitiesSearchSchema>;

export function opportunitiesSearch(patch: Partial<OpportunitiesSearch> = {}): OpportunitiesSearch {
  return { ...opportunitiesSearchSchema.parse({}), ...patch };
}

const optionalDate = z
  .union([z.literal(""), z.null(), z.undefined(), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
  .transform((value) => (value ? value : null));

export const organisationInputSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$/,
      "Use 3 to 60 lowercase letters, numbers or dashes.",
    ),
  name: z.string().trim().min(2, "Enter the organisation name.").max(120),
  kind: z.enum(ORGANISATION_KINDS),
  about: z.string().trim().max(2000).default(""),
  website: z
    .string()
    .trim()
    .max(300)
    .refine((value) => value === "" || /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(value), {
      message: "Enter the website as a full link starting with https://",
    })
    .default(""),
  city: z.string().trim().max(80).default(""),
  country: z.string().trim().max(60).default("Zimbabwe"),
  contactEmail: z
    .string()
    .trim()
    .max(200)
    .refine((value) => value === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value), {
      message: "Enter a valid contact email, or leave it empty.",
    })
    .default(""),
  publish: z.boolean().default(false),
  adultConfirmed: z.literal(true, {
    errorMap: () => ({
      message: "Confirm you are 18 or older and allowed to act for this organisation.",
    }),
  }),
});
export type OrganisationInput = z.input<typeof organisationInputSchema>;
export type OrganisationInputParsed = z.output<typeof organisationInputSchema>;

export const opportunityInputSchema = z.object({
  opportunityId: z.string().uuid().nullable().default(null),
  kind: z.enum(OPPORTUNITY_KINDS),
  title: z.string().trim().min(5, "Give the opportunity a short title.").max(120),
  description: z.string().trim().min(30, "Describe the opportunity in a few sentences.").max(4000),
  eligibility: z.string().trim().max(1500).default(""),
  offer: z.string().trim().max(300).default(""),
  categorySlug: z.string().trim().max(60).default(""),
  city: z.string().trim().max(80).default(""),
  workMode: z.enum(WORK_MODES),
  applyBy: optionalDate,
  freeToApply: z.literal(true, {
    errorMap: () => ({
      message: "Confirm that applying is free and that you will not ask talent for money.",
    }),
  }),
});
export type OpportunityInput = z.input<typeof opportunityInputSchema>;
export type OpportunityInputParsed = z.output<typeof opportunityInputSchema>;

export const opportunityStatusInputSchema = z.object({
  opportunityId: z.string().uuid(),
  status: z.enum(["open", "closed", "awarded", "cancelled"]),
});

export const applicationInputSchema = z.object({
  opportunityId: z.string().uuid(),
  businessId: z.string().uuid(),
  pitch: z.string().trim().min(30, "Write a few sentences about why you are a good fit.").max(3000),
});

export const applicationResultSchema = z.object({
  application_id: z.string(),
  conversation_id: z.string(),
});

export const applicationDecisionSchema = z.object({
  applicationId: z.string().uuid(),
  status: z.enum(["shortlisted", "declined", "selected"]),
});

export const inviteInputSchema = z.object({
  opportunityId: z.string().uuid(),
  talentSlug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Enter the talent's profile link name.")
    .max(60)
    .transform((value) => value.replace(/^.*\/talent\//, "").replace(/[/?#].*$/, "")),
  note: z.string().trim().max(500).default(""),
});

export const ownerOpportunitySchema = publicOpportunitySchema.extend({
  hidden: z.boolean(),
  invites: z.coerce.number(),
  applications: z.array(
    z.object({
      id: z.string(),
      status: z.enum(APPLICATION_STATUSES),
      pitch: z.string(),
      created_at: z.string(),
      talent_name: z.string(),
      talent_slug: z.string().nullable(),
      conversation_id: z.string().nullable(),
    }),
  ),
});
export const myOpportunitiesSchema = z.array(ownerOpportunitySchema);
export type MyOpportunities = z.infer<typeof myOpportunitiesSchema>;

export const myApplicationsSchema = z.object({
  applications: z.array(
    z.object({
      id: z.string(),
      status: z.enum(APPLICATION_STATUSES),
      created_at: z.string(),
      opportunity_id: z.string(),
      opportunity_title: z.string(),
      opportunity_status: z.enum(OPPORTUNITY_STATUSES),
      organisation_name: z.string(),
      conversation_id: z.string().nullable(),
    }),
  ),
  invites: z.array(
    z.object({
      opportunity_id: z.string(),
      opportunity_title: z.string(),
      organisation_name: z.string(),
      note: z.string(),
      created_at: z.string(),
      accepting: z.boolean(),
    }),
  ),
});
export type MyApplications = z.infer<typeof myApplicationsSchema>;

export const adminOrganisationSchema = myOrganisationSchema.extend({
  verification_note: z.string().nullable(),
  created_at: z.string(),
  opportunity_count: z.coerce.number(),
});
export const adminOrganisationsSchema = z.array(adminOrganisationSchema);
export type AdminOrganisation = z.infer<typeof adminOrganisationSchema>;
