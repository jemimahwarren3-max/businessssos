import { createAnonClient } from "@/lib/auth/session.server";
import type { Db } from "@/lib/business.server";
import {
  PROJECT_PAGE_SIZE,
  myProjectsSchema,
  myProposalsSchema,
  projectDetailSchema,
  projectListSchema,
  proposalResultSchema,
  type MyProjects,
  type MyProposals,
  type ProjectDetail,
  type ProjectInputParsed,
  type ProjectList,
  type ProjectsSearch,
} from "./talent.contract";
import { parseWith, talentFail, untypedRpc } from "./talent.server";

// Public browsing runs as an anonymous visitor, so it only ever sees open,
// unhidden projects. Order is newest first, never popularity.
export async function loadPublicProjects(search: ProjectsSearch): Promise<ProjectList> {
  const result = await untypedRpc(createAnonClient(), "list_public_projects", {
    _query: search.q,
    _category_slug: search.category,
    _work_mode: search.mode,
    _limit: PROJECT_PAGE_SIZE,
    _offset: (search.page - 1) * PROJECT_PAGE_SIZE,
  });
  return parseWith(
    "list public projects",
    result,
    projectListSchema,
    "Projects could not be loaded. Please try again.",
  );
}

async function loadProjectWith(supabase: Db, projectId: string): Promise<ProjectDetail | null> {
  const result = await untypedRpc(supabase, "get_public_project", { _project_id: projectId });
  if (result.error) talentFail("load project", result.error);
  if (result.data === null) return null;
  return parseWith(
    "load project",
    result,
    projectDetailSchema,
    "This project could not be loaded. Please try again.",
  );
}

export function loadPublicProject(projectId: string) {
  return loadProjectWith(createAnonClient(), projectId);
}

// The same project as seen by the signed-in visitor: whether they own it and
// which of their profiles already sent a proposal.
export function loadProjectForViewer(supabase: Db, projectId: string) {
  return loadProjectWith(supabase, projectId);
}

export async function saveProject(supabase: Db, input: ProjectInputParsed): Promise<string> {
  const result = await untypedRpc(supabase, "save_talent_project", {
    _project_id: input.projectId,
    _organisation_name: input.organisationName,
    _title: input.title,
    _description: input.description,
    _category_slug: input.categorySlug,
    _city: input.city,
    _work_mode: input.workMode,
    _budget_min: input.budgetMin,
    _budget_max: input.budgetMax,
    _currency: input.currency,
    _apply_by: input.applyBy,
    _starts_on: input.startsOn,
    _adult_confirmed: input.adultConfirmed,
  });
  if (result.error) talentFail("save project", result.error);
  if (typeof result.data !== "string")
    talentFail("save project", { message: "No project id returned" });
  return result.data as string;
}

export async function setMyProjectStatus(
  supabase: Db,
  input: { projectId: string; status: string },
): Promise<void> {
  const result = await untypedRpc(supabase, "set_my_project_status", {
    _project_id: input.projectId,
    _status: input.status,
  });
  if (result.error) talentFail("update project", result.error);
}

export async function loadMyProjects(supabase: Db): Promise<MyProjects> {
  const result = await untypedRpc(supabase, "list_my_projects", {});
  if (result.error) talentFail("load my projects", result.error);
  if (result.data === null) return [];
  return parseWith(
    "load my projects",
    result,
    myProjectsSchema,
    "Your projects could not be loaded. Please try again.",
  );
}

export async function submitProposal(
  supabase: Db,
  input: {
    projectId: string;
    businessId: string;
    message: string;
    price: number | null;
    timeline: string;
  },
) {
  const result = await untypedRpc(supabase, "submit_project_proposal", {
    _project_id: input.projectId,
    _business_id: input.businessId,
    _message: input.message,
    _price: input.price,
    _timeline: input.timeline,
  });
  return parseWith(
    "submit proposal",
    result,
    proposalResultSchema,
    "Your proposal could not be sent. Please try again.",
  );
}

export async function withdrawProposal(supabase: Db, proposalId: string): Promise<void> {
  const result = await untypedRpc(supabase, "withdraw_project_proposal", {
    _proposal_id: proposalId,
  });
  if (result.error) talentFail("withdraw proposal", result.error);
}

export async function decideProposal(
  supabase: Db,
  input: { proposalId: string; status: string },
): Promise<void> {
  const result = await untypedRpc(supabase, "set_project_proposal_status", {
    _proposal_id: input.proposalId,
    _status: input.status,
  });
  if (result.error) talentFail("update proposal", result.error);
}

export async function loadMyProposals(supabase: Db, businessId: string): Promise<MyProposals> {
  const result = await untypedRpc(supabase, "list_my_proposals", { _business_id: businessId });
  return parseWith(
    "load my proposals",
    result,
    myProposalsSchema,
    "Your proposals could not be loaded. Please try again.",
  );
}
