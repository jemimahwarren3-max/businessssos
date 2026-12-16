import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertCanWrite, type Db } from "@/lib/business.server";
import { authedRateLimit, ipRateLimit } from "@/lib/rate-limit.server";
import { parseAndSanitize } from "@/lib/security";
import {
  applicationDecisionSchema,
  applicationInputSchema,
  inviteInputSchema,
  opportunitiesSearchSchema,
  opportunityInputSchema,
  opportunityStatusInputSchema,
  organisationInputSchema,
} from "./opportunities.contract";
import {
  applyToOpportunity,
  decideApplication,
  inviteTalent,
  loadMyApplications,
  loadMyOpportunities,
  loadMyOrganisation,
  loadOpportunityForViewer,
  loadPublicOpportunities,
  loadPublicOpportunity,
  loadPublicOrganisation,
  saveMyOrganisation,
  saveOpportunity,
  setOpportunityStatus,
  withdrawApplication,
} from "./opportunities.server";

const publicLimit = [
  ipRateLimit({ keyPrefix: "opportunities-public", maxRequests: 60, windowSeconds: 60 }),
] as const;
const readLimit = [
  authedRateLimit({ keyPrefix: "opportunities-read", maxRequests: 120, windowSeconds: 60 }),
] as const;
const writeLimit = [
  authedRateLimit({ keyPrefix: "opportunities-write", maxRequests: 30, windowSeconds: 600 }),
] as const;

const opportunityIdOnly = z.object({ opportunityId: z.string().uuid() });

export const listPublicOpportunitiesFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) => parseAndSanitize(opportunitiesSearchSchema, data))
  .handler(async ({ data }) => loadPublicOpportunities(data));

export const getPublicOpportunityFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) => parseAndSanitize(opportunityIdOnly, data))
  .handler(async ({ data }) => loadPublicOpportunity(data.opportunityId));

export const getPublicOrganisationFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ slug: z.string().trim().toLowerCase().max(60) }), data),
  )
  .handler(async ({ data }) => loadPublicOrganisation(data.slug));

export const getOpportunityForViewerFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .inputValidator((data: unknown) => parseAndSanitize(opportunityIdOnly, data))
  .handler(async ({ data, context }) =>
    loadOpportunityForViewer(context.supabase as Db, data.opportunityId),
  );

export const getMyOrganisationFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .handler(async ({ context }) => loadMyOrganisation(context.supabase as Db));

export const saveMyOrganisationFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(organisationInputSchema, data))
  .handler(async ({ data, context }) => saveMyOrganisation(context.supabase as Db, data));

export const saveOpportunityFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(opportunityInputSchema, data))
  .handler(async ({ data, context }) => saveOpportunity(context.supabase as Db, data));

export const setOpportunityStatusFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(opportunityStatusInputSchema, data))
  .handler(async ({ data, context }) => setOpportunityStatus(context.supabase as Db, data));

export const getMyOpportunitiesFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .handler(async ({ context }) => loadMyOpportunities(context.supabase as Db));

export const decideApplicationFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(applicationDecisionSchema, data))
  .handler(async ({ data, context }) => decideApplication(context.supabase as Db, data));

export const inviteTalentFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(inviteInputSchema, data))
  .handler(async ({ data, context }) => inviteTalent(context.supabase as Db, data));

export const applyToOpportunityFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(applicationInputSchema, data))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as Db;
    await assertCanWrite(supabase, data.businessId);
    return applyToOpportunity(supabase, data);
  });

export const withdrawApplicationFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ applicationId: z.string().uuid() }), data),
  )
  .handler(async ({ data, context }) =>
    withdrawApplication(context.supabase as Db, data.applicationId),
  );

export const getMyApplicationsFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ businessId: z.string().uuid() }), data),
  )
  .handler(async ({ data, context }) =>
    loadMyApplications(context.supabase as Db, data.businessId),
  );
