import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertCanWrite, type Db } from "@/lib/business.server";
import { authedRateLimit, ipRateLimit } from "@/lib/rate-limit.server";
import { parseAndSanitize } from "@/lib/security";
import {
  customOrderPaymentSchema,
  customOrderQuoteSchema,
  customOrderRequestSchema,
  customOrderResponseSchema,
  customOrderStatusInputSchema,
} from "./talent.contract";
import {
  listSellerCustomOrders,
  loadMyCustomOrders,
  loadMyShopOrders,
  loadTalentProducts,
  quoteCustomOrder,
  recordCustomOrderPayment,
  requestCustomOrder,
  respondMyCustomOrder,
  setCustomOrderStatus,
} from "./talent-commerce.server";

const publicLimit = [
  ipRateLimit({ keyPrefix: "talent-public", maxRequests: 60, windowSeconds: 60 }),
] as const;
const requestLimit = [
  authedRateLimit({ keyPrefix: "talent-request", maxRequests: 10, windowSeconds: 600 }),
] as const;
const readLimit = [
  authedRateLimit({ keyPrefix: "talent-read", maxRequests: 120, windowSeconds: 60 }),
] as const;
const sellerLimit = [
  authedRateLimit({ keyPrefix: "talent-seller", maxRequests: 60, windowSeconds: 60 }),
] as const;

export const getTalentProductsFn = createServerFn({ method: "GET" })
  .middleware(publicLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ storefrontSlug: z.string().trim().min(1).max(40) }), data),
  )
  .handler(async ({ data }) => loadTalentProducts(data.storefrontSlug));

export const requestCustomOrderFn = createServerFn({ method: "POST" })
  .middleware(requestLimit)
  .inputValidator((data: unknown) => parseAndSanitize(customOrderRequestSchema, data))
  .handler(async ({ data, context }) => requestCustomOrder(context.supabase as Db, data));

export const getMyCustomOrdersFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .handler(async ({ context }) => loadMyCustomOrders(context.supabase as Db));

export const respondMyCustomOrderFn = createServerFn({ method: "POST" })
  .middleware(sellerLimit)
  .inputValidator((data: unknown) => parseAndSanitize(customOrderResponseSchema, data))
  .handler(async ({ data, context }) =>
    respondMyCustomOrder(context.supabase as Db, data.orderId, data.action),
  );

export const getMyShopOrdersFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .handler(async ({ context }) => loadMyShopOrders(context.supabase as Db));

export const listSellerCustomOrdersFn = createServerFn({ method: "POST" })
  .middleware(readLimit)
  .inputValidator((data: unknown) =>
    parseAndSanitize(z.object({ businessId: z.string().uuid() }), data),
  )
  .handler(async ({ data, context }) =>
    listSellerCustomOrders(context.supabase as Db, data.businessId),
  );

export const quoteCustomOrderFn = createServerFn({ method: "POST" })
  .middleware(sellerLimit)
  .inputValidator((data: unknown) => parseAndSanitize(customOrderQuoteSchema, data))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as Db;
    await assertCanWrite(supabase, data.businessId);
    await quoteCustomOrder(supabase, data);
  });

export const setCustomOrderStatusFn = createServerFn({ method: "POST" })
  .middleware(sellerLimit)
  .inputValidator((data: unknown) => parseAndSanitize(customOrderStatusInputSchema, data))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as Db;
    await assertCanWrite(supabase, data.businessId);
    await setCustomOrderStatus(supabase, data);
  });

export const recordCustomOrderPaymentFn = createServerFn({ method: "POST" })
  .middleware(sellerLimit)
  .inputValidator((data: unknown) => parseAndSanitize(customOrderPaymentSchema, data))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as Db;
    await assertCanWrite(supabase, data.businessId);
    await recordCustomOrderPayment(supabase, data);
  });
