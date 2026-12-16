import type { Db } from "@/lib/business.server";
import { loadPublicStore } from "@/lib/storefront/storefront.server";
import {
  customOrderResultSchema,
  myCustomOrdersSchema,
  myShopOrdersSchema,
  sellerCustomOrdersSchema,
  type CustomOrderRequestInput,
  type MyCustomOrders,
  type MyShopOrders,
  type SellerCustomOrders,
  type TalentProduct,
} from "./talent.contract";
import { parseWith, talentFail, untypedRpc } from "./talent.server";

export const TALENT_PROFILE_PRODUCT_LIMIT = 8;

// Products come from the talent's own published shop, so prices, stock and
// checkout stay with the shop's trusted flow.
export async function loadTalentProducts(storefrontSlug: string): Promise<TalentProduct[]> {
  const store = await loadPublicStore({ slug: storefrontSlug });
  if (!store) return [];
  return store.products.slice(0, TALENT_PROFILE_PRODUCT_LIMIT).map((product) => ({
    id: product.id,
    slug: product.slug,
    name: product.name,
    imageUrl: product.imageUrl,
    price: product.price,
    currency: product.currency,
    available: product.available,
  }));
}

export async function requestCustomOrder(supabase: Db, input: CustomOrderRequestInput) {
  const result = await untypedRpc(supabase, "request_custom_order", {
    _slug: input.slug,
    _product_id: input.productId,
    _customer_name: input.name,
    _customer_phone: input.phone,
    _description: input.description,
    _needed_by: input.neededBy,
    _fulfilment: input.fulfilment,
    _adult_confirmed: input.adultConfirmed,
  });
  return parseWith(
    "request custom order",
    result,
    customOrderResultSchema,
    "Your request could not be sent. Please try again.",
  );
}

export async function loadMyCustomOrders(supabase: Db): Promise<MyCustomOrders> {
  const result = await untypedRpc(supabase, "get_my_talent_custom_orders", {});
  if (result.error) talentFail("load my custom orders", result.error);
  if (result.data === null) return [];
  return parseWith(
    "load my custom orders",
    result,
    myCustomOrdersSchema,
    "Your custom orders could not be loaded. Please try again.",
  );
}

export async function respondMyCustomOrder(
  supabase: Db,
  orderId: string,
  action: "accept" | "cancel",
): Promise<void> {
  const result = await untypedRpc(supabase, "respond_my_custom_order", {
    _order_id: orderId,
    _action: action,
  });
  if (result.error) talentFail("respond to custom order", result.error);
}

export async function loadMyShopOrders(supabase: Db): Promise<MyShopOrders> {
  const result = await untypedRpc(supabase, "get_my_shop_orders", {});
  if (result.error) talentFail("load my shop orders", result.error);
  if (result.data === null) return [];
  return parseWith(
    "load my shop orders",
    result,
    myShopOrdersSchema,
    "Your shop orders could not be loaded. Please try again.",
  );
}

export async function listSellerCustomOrders(
  supabase: Db,
  businessId: string,
): Promise<SellerCustomOrders> {
  const result = await untypedRpc(supabase, "list_talent_custom_orders", {
    _business_id: businessId,
  });
  return parseWith(
    "list custom orders",
    result,
    sellerCustomOrdersSchema,
    "Custom orders could not be loaded. Please try again.",
  );
}

export async function quoteCustomOrder(
  supabase: Db,
  input: { orderId: string; price: number; note: string },
): Promise<void> {
  const result = await untypedRpc(supabase, "quote_talent_custom_order", {
    _order_id: input.orderId,
    _price: input.price,
    _note: input.note,
  });
  if (result.error) talentFail("quote custom order", result.error);
}

export async function setCustomOrderStatus(
  supabase: Db,
  input: { orderId: string; status: string },
): Promise<void> {
  const result = await untypedRpc(supabase, "set_talent_custom_order_status", {
    _order_id: input.orderId,
    _status: input.status,
  });
  if (result.error) talentFail("update custom order", result.error);
}

export async function recordCustomOrderPayment(
  supabase: Db,
  input: { orderId: string; note: string },
): Promise<void> {
  const result = await untypedRpc(supabase, "record_talent_custom_order_payment", {
    _order_id: input.orderId,
    _note: input.note,
  });
  if (result.error) talentFail("record custom order payment", result.error);
}
