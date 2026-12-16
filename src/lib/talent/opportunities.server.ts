import { createAnonClient } from "@/lib/auth/session.server";
import type { Db } from "@/lib/business.server";
import {
  OPPORTUNITY_PAGE_SIZE,
  applicationResultSchema,
  myApplicationsSchema,
  myOpportunitiesSchema,
  myOrganisationSchema,
  opportunityDetailSchema,
  opportunityListSchema,
  organisationPageSchema,
  type MyApplications,
  type MyOpportunities,
  type MyOrganisation,
  type OpportunitiesSearch,
  type OpportunityDetail,
  type OpportunityInputParsed,
  type OpportunityList,
  type OrganisationInputParsed,
  type OrganisationPage,
} from "./opportunities.contract";
import { parseWith, talentFail, untypedRpc } from "./talent.server";

// Public browsing runs as an anonymous visitor. Only open opportunities from
// organisations our team has checked are returned, newest first.
export async function loadPublicOpportunities(
  search: OpportunitiesSearch,
): Promise<OpportunityList> {
  const result = await untypedRpc(createAnonClient(), "list_public_opportunities", {
    _query: search.q,
    _kind: search.kind,
    _category_slug: search.category,
    _limit: OPPORTUNITY_PAGE_SIZE,
    _offset: (search.page - 1) * OPPORTUNITY_PAGE_SIZE,
  });
  return parseWith(
    "list public opportunities",
    result,
    opportunityListSchema,
    "Opportunities could not be loaded. Please try again.",
  );
}

async function loadOpportunityWith(
  supabase: Db,
  opportunityId: string,
): Promise<OpportunityDetail | null> {
  const result = await untypedRpc(supabase, "get_public_opportunity", {
    _opportunity_id: opportunityId,
  });
  if (result.error) talentFail("load opportunity", result.error);
  if (result.data === null) return null;
  return parseWith(
    "load opportunity",
    result,
    opportunityDetailSchema,
    "This opportunity could not be loaded. Please try again.",
  );
}

export function loadPublicOpportunity(opportunityId: string) {
  return loadOpportunityWith(createAnonClient(), opportunityId);
}

export function loadOpportunityForViewer(supabase: Db, opportunityId: string) {
  return loadOpportunityWith(supabase, opportunityId);
}

export async function loadPublicOrganisation(slug: string): Promise<OrganisationPage | null> {
  const result = await untypedRpc(createAnonClient(), "get_public_organisation", { _slug: slug });
  if (result.error) talentFail("load organisation", result.error);
  if (result.data === null) return null;
  return parseWith(
    "load organisation",
    result,
    organisationPageSchema,
    "This organisation could not be loaded. Please try again.",
  );
}

export async function loadMyOrganisation(supabase: Db): Promise<MyOrganisation | null> {
  const result = await untypedRpc(supabase, "get_my_organisation", {});
  if (result.error) talentFail("load organisation", result.error);
  if (result.data === null) return null;
  return parseWith(
    "load organisation",
    result,
    myOrganisationSchema,
    "Your organisation could not be loaded. Please try again.",
  );
}

export async function saveMyOrganisation(
  supabase: Db,
  input: OrganisationInputParsed,
): Promise<MyOrganisation> {
  const result = await untypedRpc(supabase, "save_my_organisation", {
    _slug: input.slug,
    _name: input.name,
    _kind: input.kind,
    _about: input.about,
    _website: input.website,
    _city: input.city,
    _country: input.country,
    _contact_email: input.contactEmail,
    _publish: input.publish,
    _adult_confirmed: input.adultConfirmed,
  });
  return parseWith(
    "save organisation",
    result,
    myOrganisationSchema,
    "Your organisation could not be saved. Please try again.",
  );
}

export async function saveOpportunity(
  supabase: Db,
  input: OpportunityInputParsed,
): Promise<string> {
  const result = await untypedRpc(supabase, "save_opportunity", {
    _opportunity_id: input.opportunityId,
    _kind: input.kind,
    _title: input.title,
    _description: input.description,
    _eligibility: input.eligibility,
    _offer: input.offer,
    _category_slug: input.categorySlug,
    _city: input.city,
    _work_mode: input.workMode,
    _apply_by: input.applyBy,
    _free_to_apply: input.freeToApply,
  });
  if (result.error) talentFail("save opportunity", result.error);
  if (typeof result.data !== "string")
    talentFail("save opportunity", { message: "No opportunity id returned" });
  return result.data as string;
}

export async function setOpportunityStatus(
  supabase: Db,
  input: { opportunityId: string; status: string },
): Promise<void> {
  const result = await untypedRpc(supabase, "set_opportunity_status", {
    _opportunity_id: input.opportunityId,
    _status: input.status,
  });
  if (result.error) talentFail("update opportunity", result.error);
}

export async function loadMyOpportunities(supabase: Db): Promise<MyOpportunities> {
  const result = await untypedRpc(supabase, "list_my_opportunities", {});
  if (result.error) talentFail("load my opportunities", result.error);
  if (result.data === null) return [];
  return parseWith(
    "load my opportunities",
    result,
    myOpportunitiesSchema,
    "Your opportunities could not be loaded. Please try again.",
  );
}

export async function applyToOpportunity(
  supabase: Db,
  input: { opportunityId: string; businessId: string; pitch: string },
) {
  const result = await untypedRpc(supabase, "apply_to_opportunity", {
    _opportunity_id: input.opportunityId,
    _business_id: input.businessId,
    _pitch: input.pitch,
  });
  return parseWith(
    "apply to opportunity",
    result,
    applicationResultSchema,
    "Your application could not be sent. Please try again.",
  );
}

export async function withdrawApplication(supabase: Db, applicationId: string): Promise<void> {
  const result = await untypedRpc(supabase, "withdraw_application", {
    _application_id: applicationId,
  });
  if (result.error) talentFail("withdraw application", result.error);
}

export async function decideApplication(
  supabase: Db,
  input: { applicationId: string; status: string },
): Promise<void> {
  const result = await untypedRpc(supabase, "set_application_status", {
    _application_id: input.applicationId,
    _status: input.status,
  });
  if (result.error) talentFail("update application", result.error);
}

export async function inviteTalent(
  supabase: Db,
  input: { opportunityId: string; talentSlug: string; note: string },
): Promise<void> {
  const result = await untypedRpc(supabase, "invite_talent_to_opportunity", {
    _opportunity_id: input.opportunityId,
    _talent_slug: input.talentSlug,
    _note: input.note,
  });
  if (result.error) talentFail("invite talent", result.error);
}

export async function loadMyApplications(
  supabase: Db,
  businessId: string,
): Promise<MyApplications> {
  const result = await untypedRpc(supabase, "list_my_applications", { _business_id: businessId });
  return parseWith(
    "load my applications",
    result,
    myApplicationsSchema,
    "Your applications could not be loaded. Please try again.",
  );
}
