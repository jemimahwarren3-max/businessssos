import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Db } from "@/lib/business.server";
import { authedRateLimit, ipRateLimit } from "@/lib/rate-limit.server";
import { parseAndSanitize } from "@/lib/security";
import {
  bookingRequestSchema,
  messageInputSchema,
  quoteRequestSchema,
  reportInputSchema,
  reviewInputSchema,
  achievementInputSchema,
  discoverSearchSchema,
  portfolioItemInputSchema,
  talentProfileInputSchema,
} from "./talent.contract";
import {
  cancelMyTalentBooking,
  listMyConversations,
  loadConversation,
  loadMyTalentRequests,
  loadPublicTalentReviews,
  loadPublicTalentServices,
  loadPublicTalentSlots,
  reportContent,
  requestTalentBooking,
  requestTalentQuotes,
  sendConversationMessage,
  setConversationBlocked,
  submitTalentReview,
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

// Phase 2: services, booking, quotes, messages, reviews and reports.

const slugOnly = z.object({ slug: z.string().trim().toLowerCase().max(60) });
const requestLimit = [
  authedRateLimit({ keyPrefix: "talent-request", maxRequests: 10, windowSeconds: 600 }),
] as const;
const messageLimit = [
  authedRateLimit({ keyPrefix: "talent-message", maxRequests: 30, windowSeconds: 60 }),
] as const;
const readLimit = [
  authedRateLimit({ keyPrefix: "talent-read", maxRequests: 120, windowSeconds: 60 }),
] as const;

export const getPublicTalentServicesFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) => parseAndSanitize(slugOnly, data))
  .handler(async ({ data }) => loadPublicTalentServices(data.slug));

export const getPublicTalentReviewsFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) => parseAndSanitize(slugOnly, data))
  .handler(async ({ data }) => loadPublicTalentReviews(data.slug));

export const getPublicTalentSlotsFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(
      slugOnly.extend({
        serviceId: z.string().uuid(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      }),
      data,
    ),
  )
  .handler(async ({ data }) => loadPublicTalentSlots(data.slug, data.serviceId, data.date));

export const requestTalentBookingFn = createServerFn({ method: "POST" })
  .middleware(requestLimit)
  .inputValidator((data: unknown) => parseAndSanitize(bookingRequestSchema, data))
  .handler(async ({ data, context }) => requestTalentBooking(context.supabase as Db, data));

export const requestTalentQuotesFn = createServerFn({ method: "POST" })
  .middleware(requestLimit)
  .inputValidator((data: unknown) => parseAndSanitize(quoteRequestSchema, data))
  .handler(async ({ data, context }) => requestTalentQuotes(context.supabase as Db, data));

export const getMyTalentRequestsFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .handler(async ({ context }) => loadMyTalentRequests(context.supabase as Db));

export const cancelMyTalentBookingFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ bookingId: z.string().uuid() }), data),
  )
  .handler(async ({ data, context }) =>
    cancelMyTalentBooking(context.supabase as Db, data.bookingId),
  );

export const submitTalentReviewFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown) => parseAndSanitize(reviewInputSchema, data))
  .handler(async ({ data, context }) => submitTalentReview(context.supabase as Db, data));

export const listMyConversationsFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ businessId: z.string().uuid().nullable().default(null) }), data),
  )
  .handler(async ({ data, context }) =>
    listMyConversations(context.supabase as Db, data.businessId),
  );

export const getConversationFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .inputValidator((data: unknown) => parseAndSanitize(z.object({ id: z.string().uuid() }), data))
  .handler(async ({ data, context }) => loadConversation(context.supabase as Db, data.id));

export const sendConversationMessageFn = createServerFn({ method: "POST" })
  .middleware(messageLimit)
  .inputValidator((data: unknown) => parseAndSanitize(messageInputSchema, data))
  .handler(async ({ data, context }) =>
    sendConversationMessage(context.supabase as Db, data.conversationId, data.body),
  );

export const setConversationBlockedFn = createServerFn({ method: "POST" })
  .middleware(authed)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ conversationId: z.string().uuid(), blocked: z.boolean() }), data),
  )
  .handler(async ({ data, context }) =>
    setConversationBlocked(context.supabase as Db, data.conversationId, data.blocked),
  );

export const reportContentFn = createServerFn({ method: "POST" })
  .middleware(requestLimit)
  .inputValidator((data: unknown) => parseAndSanitize(reportInputSchema, data))
  .handler(async ({ data, context }) => reportContent(context.supabase as Db, data));
