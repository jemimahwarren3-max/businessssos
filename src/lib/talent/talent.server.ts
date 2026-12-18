import type { Json } from "@/integrations/supabase/types";
import { createAnonClient } from "@/lib/auth/session.server";
import { AppError, assertCanWrite, dbFail, type Db } from "@/lib/business.server";
import {
  PRODUCT_MEDIA_BUCKET,
  PRODUCT_MEDIA_MAX_BYTES,
  extensionForKind,
  sniffProductImage,
} from "@/lib/product-media";
import { z } from "zod";
import {
  DISCOVER_PAGE_SIZE,
  conversationSchema,
  conversationSummarySchema,
  myRequestsSchema,
  publicReviewsSchema,
  publicServiceSchema,
  type BookingRequestInput,
  type Conversation,
  type ConversationSummary,
  type MyRequests,
  type PublicReviews,
  type PublicService,
  type QuoteRequestInput,
  type ReportInput,
  type ReviewInput,
  discoverResultSchema,
  talentProfileSchema,
  type DiscoverResult,
  type DiscoverSearch,
  type AchievementInput,
  type PortfolioItemInput,
  type TalentProfile,
  type TalentProfileInput,
} from "./talent.contract";

type RpcResult = { data: Json | null; error: { message?: string; code?: string } | null };

export async function untypedRpc(
  client: Db,
  fn: string,
  args: Record<string, unknown>,
): Promise<RpcResult> {
  const rpc = client.rpc as unknown as (
    name: string,
    params: Record<string, unknown>,
  ) => Promise<RpcResult>;
  // Call through the client so supabase-js keeps its `this` binding.
  return rpc.call(client, fn, args);
}

/** Our talent functions raise B0001 (validation) and B0002 (permission) with plain messages. */
export function talentFail(context: string, error: { message?: string; code?: string }): never {
  const code = error.code ?? "";
  const message =
    (error.message ?? "")
      .replace(/^ERROR:\s*/i, "")
      .split("\n")[0]
      ?.trim() ?? "";
  if ((code === "B0001" || code === "B0002" || code === "P0001") && message) {
    console.error(`[businessos] ${context}`, error);
    throw new AppError(message);
  }
  dbFail(context, error);
}

function parseProfile(context: string, result: RpcResult): TalentProfile | null {
  if (result.error) talentFail(context, result.error);
  if (result.data === null) return null;
  const parsed = talentProfileSchema.safeParse(result.data);
  if (!parsed.success) {
    console.error(`[businessos] ${context} payload`, parsed.error.flatten());
    throw new AppError("The profile could not be read. Please try again.");
  }
  return parsed.data;
}

export async function loadMyTalentProfile(
  supabase: Db,
  businessId: string,
): Promise<TalentProfile | null> {
  const result = await untypedRpc(supabase, "get_my_talent_profile", { _business_id: businessId });
  return parseProfile("load talent profile", result);
}

export async function loadPublicTalentProfile(slug: string): Promise<TalentProfile | null> {
  const result = await untypedRpc(createAnonClient(), "get_public_talent_profile", { _slug: slug });
  return parseProfile("load public talent profile", result);
}

export async function saveTalentProfile(
  supabase: Db,
  input: TalentProfileInput,
): Promise<TalentProfile | null> {
  const socialLinks = Object.fromEntries(
    Object.entries(input.socialLinks).filter(([, value]) => Boolean(value)),
  );
  const result = await untypedRpc(supabase, "save_talent_profile", {
    _business_id: input.businessId,
    _profile: {
      slug: input.slug,
      display_name: input.displayName,
      headline: input.headline,
      bio: input.bio,
      city: input.city,
      country: input.country,
      service_area: input.serviceArea,
      work_mode: input.workMode,
      years_experience: input.yearsExperience === null ? "" : String(input.yearsExperience),
      languages: input.languages,
      availability: input.availability,
      social_links: socialLinks,
      avatar_url: input.avatarUrl,
      cover_url: input.coverUrl,
      adult_confirmed: input.adultConfirmed,
      is_published: input.isPublished,
    },
    _category_slugs: input.categorySlugs,
    _skills: input.skills,
  });
  return parseProfile("save talent profile", result);
}

export async function savePortfolioItem(
  supabase: Db,
  input: PortfolioItemInput,
): Promise<TalentProfile | null> {
  const result = await untypedRpc(supabase, "save_portfolio_item", {
    _business_id: input.businessId,
    _item: {
      id: input.id ?? "",
      kind: input.kind,
      title: input.title,
      description: input.description,
      media_url: input.mediaUrl,
      link_url: input.linkUrl,
      sort_order: input.sortOrder,
    },
  });
  return parseProfile("save portfolio item", result);
}

export async function deletePortfolioItem(
  supabase: Db,
  businessId: string,
  id: string,
): Promise<TalentProfile | null> {
  const result = await untypedRpc(supabase, "delete_portfolio_item", {
    _business_id: businessId,
    _id: id,
  });
  return parseProfile("delete portfolio item", result);
}

export async function saveAchievement(
  supabase: Db,
  input: AchievementInput,
): Promise<TalentProfile | null> {
  const result = await untypedRpc(supabase, "save_talent_achievement", {
    _business_id: input.businessId,
    _item: {
      id: input.id ?? "",
      title: input.title,
      issuer: input.issuer,
      year: input.year === null ? "" : String(input.year),
      description: input.description,
    },
  });
  return parseProfile("save achievement", result);
}

export async function deleteAchievement(
  supabase: Db,
  businessId: string,
  id: string,
): Promise<TalentProfile | null> {
  const result = await untypedRpc(supabase, "delete_talent_achievement", {
    _business_id: businessId,
    _id: id,
  });
  return parseProfile("delete achievement", result);
}

export type TalentImageKind = "avatar" | "cover" | "portfolio";

export async function uploadTalentImage(
  supabase: Db,
  businessId: string,
  kind: TalentImageKind,
  file: File,
): Promise<{ imageUrl: string }> {
  await assertCanWrite(supabase, businessId);
  if (file.size <= 0 || file.size > PRODUCT_MEDIA_MAX_BYTES) {
    throw new AppError("Use a JPEG, PNG, or WebP photo under 2 MB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffProductImage(bytes, file.type);
  if (!mime) throw new AppError("Use a JPEG, PNG, or WebP photo under 2 MB.");

  const path = `${businessId}/talent/${kind}/${crypto.randomUUID()}.${extensionForKind(mime)}`;
  const { error } = await supabase.storage
    .from(PRODUCT_MEDIA_BUCKET)
    .upload(path, bytes, { contentType: mime, upsert: false });
  if (error) {
    console.error("[businessos] talent image upload", error);
    throw new AppError("Couldn't save that photo. Please try again.");
  }
  const { data } = supabase.storage.from(PRODUCT_MEDIA_BUCKET).getPublicUrl(path);
  return { imageUrl: data.publicUrl };
}

export async function loadDiscover(search: DiscoverSearch): Promise<DiscoverResult> {
  const result = await untypedRpc(createAnonClient(), "search_talent", {
    _query: search.q,
    _category: search.category,
    _city: search.city,
    _work_mode: search.mode,
    _verified_only: search.verified,
    _min_rating: search.rating > 0 ? search.rating : null,
    _limit: DISCOVER_PAGE_SIZE,
    _offset: (search.page - 1) * DISCOVER_PAGE_SIZE,
  });
  if (result.error) talentFail("search talent", result.error);
  const parsed = discoverResultSchema.safeParse(result.data);
  if (!parsed.success) {
    console.error("[businessos] search talent payload", parsed.error.flatten());
    throw new AppError("Search is not available right now. Please try again.");
  }
  return parsed.data;
}

export function parseWith<T>(
  context: string,
  result: RpcResult,
  schema: z.ZodType<T>,
  fallback: string,
): T {
  if (result.error) talentFail(context, result.error);
  const parsed = schema.safeParse(result.data);
  if (!parsed.success) {
    console.error(`[businessos] ${context} payload`, parsed.error.flatten());
    throw new AppError(fallback);
  }
  return parsed.data;
}

export async function loadPublicTalentServices(slug: string): Promise<PublicService[]> {
  const result = await untypedRpc(createAnonClient(), "get_public_talent_services", {
    _slug: slug,
  });
  return parseWith(
    "load talent services",
    result,
    z.array(publicServiceSchema),
    "Services could not be loaded. Please try again.",
  );
}

export async function loadPublicTalentSlots(
  slug: string,
  serviceId: string,
  date: string,
): Promise<string[]> {
  const result = await untypedRpc(createAnonClient(), "list_public_talent_slots", {
    _slug: slug,
    _service_id: serviceId,
    _on: date,
  });
  return parseWith(
    "load talent slots",
    result,
    z.array(z.string()),
    "Times could not be loaded. Please try again.",
  );
}

export async function loadPublicTalentReviews(slug: string): Promise<PublicReviews> {
  const result = await untypedRpc(createAnonClient(), "get_public_talent_reviews", { _slug: slug });
  return parseWith(
    "load talent reviews",
    result,
    publicReviewsSchema,
    "Reviews could not be loaded. Please try again.",
  );
}

const bookingResultSchema = z.object({
  booking_id: z.string().uuid(),
  status: z.string(),
  conversation_id: z.string().uuid().nullable(),
});

export async function requestTalentBooking(supabase: Db, input: BookingRequestInput) {
  const result = await untypedRpc(supabase, "request_talent_booking", {
    _slug: input.slug,
    _service_id: input.serviceId,
    _starts_at: input.startsAt,
    _customer_name: input.name,
    _customer_phone: input.phone,
    _notes: input.notes,
    _adult_confirmed: input.adultConfirmed,
  });
  return parseWith(
    "request talent booking",
    result,
    bookingResultSchema,
    "Your request could not be sent. Please try again.",
  );
}

const quoteResultSchema = z.object({
  sent: z.coerce.number(),
  broadcast_id: z.string().uuid().nullable(),
});

export async function requestTalentQuotes(supabase: Db, input: QuoteRequestInput) {
  const result = await untypedRpc(supabase, "request_talent_quotes", {
    _slugs: input.slugs,
    _service_id: input.serviceId,
    _customer_name: input.name,
    _customer_phone: input.phone,
    _description: input.description,
    _preferred_date: input.preferredDate,
    _adult_confirmed: input.adultConfirmed,
  });
  return parseWith(
    "request talent quotes",
    result,
    quoteResultSchema,
    "Your request could not be sent. Please try again.",
  );
}

export async function loadMyTalentRequests(supabase: Db): Promise<MyRequests> {
  const result = await untypedRpc(supabase, "get_my_talent_requests", {});
  if (result.error) talentFail("load my requests", result.error);
  if (result.data === null) return { bookings: [], quotes: [] };
  return parseWith(
    "load my requests",
    result,
    myRequestsSchema,
    "Your requests could not be loaded. Please try again.",
  );
}

export async function cancelMyTalentBooking(supabase: Db, bookingId: string): Promise<void> {
  const result = await untypedRpc(supabase, "cancel_my_talent_booking", {
    _booking_id: bookingId,
  });
  if (result.error) talentFail("cancel booking", result.error);
}

export async function submitTalentReview(supabase: Db, input: ReviewInput): Promise<void> {
  const result = await untypedRpc(supabase, "submit_talent_review", {
    _booking_id: input.bookingId,
    _rating: input.rating,
    _body: input.body,
  });
  if (result.error) talentFail("submit review", result.error);
}

export async function listMyConversations(
  supabase: Db,
  businessId: string | null,
): Promise<ConversationSummary[]> {
  const result = await untypedRpc(supabase, "list_my_conversations", {
    _business_id: businessId,
  });
  return parseWith(
    "list conversations",
    result,
    z.array(conversationSummarySchema),
    "Messages could not be loaded. Please try again.",
  );
}

export async function loadConversation(supabase: Db, id: string): Promise<Conversation> {
  const result = await untypedRpc(supabase, "get_conversation", { _conversation_id: id });
  return parseWith(
    "load conversation",
    result,
    conversationSchema,
    "This conversation could not be loaded. Please try again.",
  );
}

export async function sendConversationMessage(
  supabase: Db,
  conversationId: string,
  body: string,
): Promise<void> {
  const result = await untypedRpc(supabase, "send_conversation_message", {
    _conversation_id: conversationId,
    _body: body,
  });
  if (result.error) talentFail("send message", result.error);
}

export async function setConversationBlocked(
  supabase: Db,
  conversationId: string,
  blocked: boolean,
): Promise<void> {
  const result = await untypedRpc(supabase, "set_conversation_blocked", {
    _conversation_id: conversationId,
    _blocked: blocked,
  });
  if (result.error) talentFail("block conversation", result.error);
}

export async function reportContent(supabase: Db, input: ReportInput): Promise<void> {
  const result = await untypedRpc(supabase, "report_content", {
    _target_kind: input.targetKind,
    _target_id: input.targetId,
    _reason: input.reason,
    _detail: input.detail,
  });
  if (result.error) talentFail("report content", result.error);
}
