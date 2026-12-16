import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Db } from "@/lib/business.server";
import { authedRateLimit, ipRateLimit } from "@/lib/rate-limit.server";
import { parseAndSanitize } from "@/lib/security";
import {
  achievementInputSchema,
  discoverSearchSchema,
  portfolioItemInputSchema,
  talentProfileInputSchema,
} from "./talent.contract";
import {
  deleteAchievement,
  deletePortfolioItem,
  loadDiscover,
  loadMyTalentProfile,
  loadPublicTalentProfile,
  saveAchievement,
  savePortfolioItem,
  saveTalentProfile,
  uploadTalentImage,
  type TalentImageKind,
} from "./talent.server";

const publicLimit = [
  ipRateLimit({ keyPrefix: "talent-public", maxRequests: 60, windowSeconds: 60 }),
] as const;
const authed = [
  authedRateLimit({ keyPrefix: "talent-edit", maxRequests: 60, windowSeconds: 60 }),
] as const;

const businessOnly = z.object({ businessId: z.string().uuid() });
const businessAndId = z.object({ businessId: z.string().uuid(), id: z.string().uuid() });

export const getPublicTalentProfileFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ slug: z.string().trim().toLowerCase().max(60) }), data),
  )
  .handler(async ({ data }) => loadPublicTalentProfile(data.slug));

export const searchTalentFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) => parseAndSanitize(discoverSearchSchema, data))
  .handler(async ({ data }) => loadDiscover(data));

export const getMyTalentProfileFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown) => parseAndSanitize(businessOnly, data))
  .handler(async ({ data, context }) =>
    loadMyTalentProfile(context.supabase as Db, data.businessId),
  );

export const saveTalentProfileFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown) => parseAndSanitize(talentProfileInputSchema, data))
  .handler(async ({ data, context }) => saveTalentProfile(context.supabase as Db, data));

export const savePortfolioItemFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown) => parseAndSanitize(portfolioItemInputSchema, data))
  .handler(async ({ data, context }) => savePortfolioItem(context.supabase as Db, data));

export const deletePortfolioItemFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown) => parseAndSanitize(businessAndId, data))
  .handler(async ({ data, context }) =>
    deletePortfolioItem(context.supabase as Db, data.businessId, data.id),
  );

export const saveAchievementFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown) => parseAndSanitize(achievementInputSchema, data))
  .handler(async ({ data, context }) => saveAchievement(context.supabase as Db, data));

export const deleteAchievementFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown) => parseAndSanitize(businessAndId, data))
  .handler(async ({ data, context }) =>
    deleteAchievement(context.supabase as Db, data.businessId, data.id),
  );

const IMAGE_KINDS: readonly TalentImageKind[] = ["avatar", "cover", "portfolio"];

export const uploadTalentImageFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown): { businessId: string; kind: TalentImageKind; file: File } => {
    if (!(data instanceof FormData)) throw new Error("Choose a photo.");
    const businessId = String(data.get("businessId") ?? "");
    const kind = String(data.get("kind") ?? "") as TalentImageKind;
    const file = data.get("file");
    if (!z.string().uuid().safeParse(businessId).success) {
      throw new Error("That profile could not be found.");
    }
    if (!IMAGE_KINDS.includes(kind)) throw new Error("Invalid image type.");
    if (!(file instanceof File)) throw new Error("Choose a photo.");
    return { businessId, kind, file };
  })
  .handler(async ({ data, context }) =>
    uploadTalentImage(context.supabase as Db, data.businessId, data.kind, data.file),
  );
