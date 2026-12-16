import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertCanWrite, type Db } from "@/lib/business.server";
import { authedRateLimit, ipRateLimit } from "@/lib/rate-limit.server";
import { parseAndSanitize } from "@/lib/security";
import {
  projectInputSchema,
  projectStatusInputSchema,
  projectsSearchSchema,
  proposalDecisionSchema,
  proposalInputSchema,
} from "./talent.contract";
import {
  decideProposal,
  loadMyProjects,
  loadMyProposals,
  loadProjectForViewer,
  loadPublicProject,
  loadPublicProjects,
  saveProject,
  setMyProjectStatus,
  submitProposal,
  withdrawProposal,
} from "./projects.server";

const publicLimit = [
  ipRateLimit({ keyPrefix: "projects-public", maxRequests: 60, windowSeconds: 60 }),
] as const;
const readLimit = [
  authedRateLimit({ keyPrefix: "projects-read", maxRequests: 120, windowSeconds: 60 }),
] as const;
const writeLimit = [
  authedRateLimit({ keyPrefix: "projects-write", maxRequests: 30, windowSeconds: 600 }),
] as const;

const projectIdOnly = z.object({ projectId: z.string().uuid() });

export const listPublicProjectsFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) => parseAndSanitize(projectsSearchSchema, data))
  .handler(async ({ data }) => loadPublicProjects(data));

export const getPublicProjectFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) => parseAndSanitize(projectIdOnly, data))
  .handler(async ({ data }) => loadPublicProject(data.projectId));

export const getProjectForViewerFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .inputValidator((data: unknown) => parseAndSanitize(projectIdOnly, data))
  .handler(async ({ data, context }) =>
    loadProjectForViewer(context.supabase as Db, data.projectId),
  );

export const saveProjectFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(projectInputSchema, data))
  .handler(async ({ data, context }) => saveProject(context.supabase as Db, data));

export const setMyProjectStatusFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(projectStatusInputSchema, data))
  .handler(async ({ data, context }) => setMyProjectStatus(context.supabase as Db, data));

export const getMyProjectsFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .handler(async ({ context }) => loadMyProjects(context.supabase as Db));

export const decideProposalFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(proposalDecisionSchema, data))
  .handler(async ({ data, context }) => decideProposal(context.supabase as Db, data));

export const submitProposalFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) => parseAndSanitize(proposalInputSchema, data))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as Db;
    await assertCanWrite(supabase, data.businessId);
    return submitProposal(supabase, data);
  });

export const withdrawProposalFn = createServerFn({ method: "POST" })
  .middleware(writeLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ proposalId: z.string().uuid() }), data),
  )
  .handler(async ({ data, context }) => withdrawProposal(context.supabase as Db, data.proposalId));

export const getMyProposalsFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ businessId: z.string().uuid() }), data),
  )
  .handler(async ({ data, context }) => loadMyProposals(context.supabase as Db, data.businessId));
