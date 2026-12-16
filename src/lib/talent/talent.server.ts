import type { Json } from "@/integrations/supabase/types";
import { createAnonClient } from "@/lib/auth/session.server";
import { AppError, assertCanWrite, dbFail, type Db } from "@/lib/business.server";
import {
  PRODUCT_MEDIA_BUCKET,
  PRODUCT_MEDIA_MAX_BYTES,
  extensionForKind,
  sniffProductImage,
} from "@/lib/product-media";
import {
  DISCOVER_PAGE_SIZE,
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

async function untypedRpc(
  client: Db,
  fn: string,
  args: Record<string, unknown>,
): Promise<RpcResult> {
  const rpc = client.rpc as unknown as (
    name: string,
    params: Record<string, unknown>,
  ) => Promise<RpcResult>;
  return rpc(fn, args);
}

/** Our talent functions raise B0001 (validation) and B0002 (permission) with plain messages. */
function talentFail(context: string, error: { message?: string; code?: string }): never {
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
