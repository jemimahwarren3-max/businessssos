import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authedRateLimit } from "@/lib/rate-limit.server";
import { listTalentProfilesAdmin, setTalentVerificationAdmin } from "@/lib/admin/admin.server";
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
