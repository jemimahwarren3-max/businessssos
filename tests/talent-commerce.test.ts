import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CUSTOM_ORDER_STATUSES,
  CUSTOM_ORDER_STATUS_LABEL,
  customOrderQuoteSchema,
  customOrderRequestSchema,
  customOrderResponseSchema,
  customOrderStatusInputSchema,
} from "@/lib/talent/talent.contract";

const sql = readFileSync(
  join(process.cwd(), "supabase/migrations/20261216120000_talent_custom_orders.sql"),
  "utf8",
);
const id = "11111111-1111-4111-8111-111111111111";

const request = {
  slug: "rudo-designs",
  productId: null,
  name: "Chipo",
  phone: "0771234567",
  description: "A blue dress in size 12 for a wedding",
  neededBy: null,
  fulfilment: "pickup",
  adultConfirmed: true,
};

describe("custom order inputs", () => {
  it("needs an adult, a phone, a description and a fulfilment choice", () => {
    expect(customOrderRequestSchema.safeParse(request).success).toBe(true);
    expect(customOrderRequestSchema.safeParse({ ...request, adultConfirmed: false }).success).toBe(
      false,
    );
    expect(customOrderRequestSchema.safeParse({ ...request, description: "dress" }).success).toBe(
      false,
    );
    expect(customOrderRequestSchema.safeParse({ ...request, fulfilment: "post" }).success).toBe(
      false,
    );
  });

  it("only takes a price above zero", () => {
    const base = { businessId: id, orderId: id, note: "" };
    expect(customOrderQuoteSchema.safeParse({ ...base, price: 0 }).success).toBe(false);
    expect(customOrderQuoteSchema.safeParse({ ...base, price: 25.5 }).success).toBe(true);
  });

  it("does not let the seller accept for the customer, or the customer move the order", () => {
    expect(
      customOrderStatusInputSchema.safeParse({ businessId: id, orderId: id, status: "accepted" })
        .success,
    ).toBe(false);
    expect(customOrderResponseSchema.safeParse({ orderId: id, action: "complete" }).success).toBe(
      false,
    );
  });

  it("labels every status", () => {
    for (const status of CUSTOM_ORDER_STATUSES) {
      expect(CUSTOM_ORDER_STATUS_LABEL[status]).toBeTruthy();
    }
  });
});

describe("custom order migration", () => {
  it("keeps the table private behind row-level security", () => {
    expect(sql).toMatch(/alter table public\.talent_custom_orders enable row level security/);
    expect(sql).not.toMatch(/disable row level security/i);
    expect(sql).not.toMatch(/drop table/i);
    expect(sql).toMatch(/revoke all on public\.talent_custom_orders from anon/);
  });

  it("needs recorded payment before an order is completed", () => {
    expect(sql).toMatch(/check \(status <> 'completed' or payment_status = 'paid'\)/);
    expect(sql).toMatch(/Record the payment before you mark the order completed/);
  });

  it("only lets people with the right permission act as the seller", () => {
    expect(sql).toMatch(/has_permission\(_row\.business_id, 'orders\.manage'\)/);
    expect(sql).toMatch(/has_permission\(_row\.business_id, 'payments\.record'\)/);
  });

  it("does not take payments or create sales", () => {
    expect(sql).not.toMatch(/create_sale/);
    expect(sql).not.toMatch(/paynow/i);
  });

  it("keeps request functions away from anonymous visitors", () => {
    expect(sql).toMatch(
      /revoke all on function public\.request_custom_order\([^)]*\)\s+from public, anon;/,
    );
    expect(sql).toMatch(/revoke all on function public\.get_my_shop_orders\(\) from public, anon;/);
  });

  it("uses no em dashes", () => {
    expect(sql).not.toContain("\u2014");
  });
});
