import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authedRateLimit } from "@/lib/rate-limit.server";
import {
  listContentReportsAdmin,
  listTalentProfilesAdmin,
  listTalentReviewsAdmin,
  resolveContentReportAdmin,
  setProjectHiddenAdmin,
  setTalentReviewStatusAdmin,
  setTalentVerificationAdmin,
} from "@/lib/admin/admin.server";
import { adminVerificationInputSchema } from "./talent.contract";

const adminLimit = [
  authedRateLimit({ keyPrefix: "admin-talent", maxRequests: 30, windowSeconds: 60 }),
] as const;

export const getAdminTalentProfilesFn = createServerFn({ method: "POST" })
  .middleware(adminLimit)
  .inputValidator((data: unknown) =>
    z.object({ search: z.string().trim().max(80).default("") }).parse(data ?? {}),
  )
  .handler(async ({ data, context }) =>
    listTalentProfilesAdmin(context.userId, context.tokens, data.search),
  );

export const setTalentVerificationFn = createServerFn({ method: "POST" })
  .middleware(adminLimit)
  .inputValidator((data: unknown) => adminVerificationInputSchema.parse(data))
  .handler(async ({ data, context }) =>
    setTalentVerificationAdmin(context.userId, context.tokens, data),
  );

const noteSchema = z.string().trim().min(4, "Write down what you decided and why.").max(500);

export const getAdminContentReportsFn = createServerFn({ method: "POST" })
  .middleware(adminLimit)
  .inputValidator((data: unknown) =>
    z
      .object({ status: z.enum(["open", "resolved", "dismissed"]).nullable().default("open") })
      .parse(data ?? {}),
  )
  .handler(async ({ data, context }) =>
    listContentReportsAdmin(context.userId, context.tokens, data.status),
  );

export const resolveContentReportFn = createServerFn({ method: "POST" })
  .middleware(adminLimit)
  .inputValidator((data: unknown) =>
    z
      .object({
        reportId: z.string().uuid(),
        status: z.enum(["open", "resolved", "dismissed"]),
        note: noteSchema,
      })
      .parse(data),
  )
  .handler(async ({ data, context }) =>
    resolveContentReportAdmin(context.userId, context.tokens, data),
  );

export const getAdminTalentReviewsFn = createServerFn({ method: "POST" })
  .middleware(adminLimit)
  .handler(async ({ context }) => listTalentReviewsAdmin(context.userId, context.tokens));

export const setTalentReviewStatusFn = createServerFn({ method: "POST" })
  .middleware(adminLimit)
  .inputValidator((data: unknown) =>
    z
      .object({
        reviewId: z.string().uuid(),
        status: z.enum(["published", "hidden"]),
        note: noteSchema,
      })
      .parse(data),
  )
  .handler(async ({ data, context }) =>
    setTalentReviewStatusAdmin(context.userId, context.tokens, data),
  );

export const setProjectHiddenFn = createServerFn({ method: "POST" })
  .middleware(adminLimit)
  .inputValidator((data: unknown) =>
    z.object({ projectId: z.string().uuid(), hidden: z.boolean(), note: noteSchema }).parse(data),
  )
  .handler(async ({ data, context }) =>
    setProjectHiddenAdmin(context.userId, context.tokens, data),
  );
