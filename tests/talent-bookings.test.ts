import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  QUOTE_MAX_TALENTS,
  bookingRequestSchema,
  discoverSearchSchema,
  formatTalentPrice,
  messageInputSchema,
  quoteRequestSchema,
  reportInputSchema,
  reviewInputSchema,
} from "@/lib/talent/talent.contract";
import { servicePricingTypeSchema } from "@/lib/services.schemas";

const migration = (name: string) =>
  readFileSync(join(process.cwd(), "supabase/migrations", name), "utf8");

const booking = {
  slug: "tanaka-photo",
  serviceId: "11111111-1111-4111-8111-111111111111",
  startsAt: "2026-12-20T08:00:00+00:00",
  name: "Rudo",
  phone: "+263 77 123 4567",
  notes: "",
  adultConfirmed: true,
};

describe("talent requests", () => {
  it("needs an adult confirmation and a reachable phone", () => {
    expect(bookingRequestSchema.safeParse(booking).success).toBe(true);
    expect(bookingRequestSchema.safeParse({ ...booking, adultConfirmed: false }).success).toBe(
      false,
    );
    expect(bookingRequestSchema.safeParse({ ...booking, phone: "12-34" }).success).toBe(false);
  });

  it("limits quote requests to a few people", () => {
    const base = {
      slugs: ["a"],
      serviceId: null,
      name: "Rudo",
      phone: "0771234567",
      description: "Photos for a wedding in Gweru",
      preferredDate: null,
      adultConfirmed: true,
    };
    expect(quoteRequestSchema.safeParse(base).success).toBe(true);
    const many = Array.from({ length: QUOTE_MAX_TALENTS + 1 }, (_, i) => `t${i}`);
    expect(quoteRequestSchema.safeParse({ ...base, slugs: many }).success).toBe(false);
    expect(quoteRequestSchema.safeParse({ ...base, slugs: [] }).success).toBe(false);
    expect(quoteRequestSchema.safeParse({ ...base, description: "hi" }).success).toBe(false);
  });

  it("checks reviews, messages and reports", () => {
    const id = "22222222-2222-4222-8222-222222222222";
    expect(
      reviewInputSchema.safeParse({ bookingId: id, rating: 0, body: "Great work done" }).success,
    ).toBe(false);
    expect(
      reviewInputSchema.safeParse({ bookingId: id, rating: 5, body: "Great work done" }).success,
    ).toBe(true);
    expect(messageInputSchema.safeParse({ conversationId: id, body: "  " }).success).toBe(false);
    expect(
      reportInputSchema.safeParse({ targetKind: "profile", targetId: id, reason: "scam" }).success,
    ).toBe(true);
    expect(
      reportInputSchema.safeParse({ targetKind: "review", targetId: id, reason: "scam" }).success,
    ).toBe(false);
  });

  it("shows prices with their unit and never invents one", () => {
    expect(formatTalentPrice(25, "USD", "hourly")).toContain("an hour");
    expect(formatTalentPrice(25, "USD", "quote")).toBe("Price on request");
    expect(formatTalentPrice(0, "USD", "fixed")).toBe("Price on request");
    expect(formatTalentPrice(100, "ZiG", "per_event")).toBe("ZiG 100 an event");
  });

  it("accepts the new pricing models for services", () => {
    for (const type of [
      "fixed",
      "quote",
      "hourly",
      "per_session",
      "per_event",
      "per_person",
      "per_project",
    ]) {
      expect(servicePricingTypeSchema.safeParse(type).success).toBe(true);
    }
  });

  it("filters Discover by rating only within 0 to 5", () => {
    expect(discoverSearchSchema.parse({ rating: "4" }).rating).toBe(4);
    expect(discoverSearchSchema.parse({ rating: "9" }).rating).toBe(0);
  });
});

describe("talent bookings migration", () => {
  const sql = migration("20261216110000_talent_bookings_messages.sql");
  const ratings = migration("20261216111000_talent_discovery_ratings.sql");

  it("keeps row level security on and blocks direct writes", () => {
    for (const table of [
      "quote_broadcasts",
      "conversations",
      "conversation_messages",
      "content_reports",
      "talent_reviews",
    ]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
    }
    for (const text of [sql, ratings]) {
      expect(text).not.toMatch(/disable row level security/i);
      expect(text).not.toMatch(/drop table/i);
      expect(text).not.toMatch(/grant (insert|update|delete)/i);
    }
  });

  it("keeps requests for signed-in adults and moderation for the team", () => {
    expect(sql).toMatch(
      /grant execute on function public\.request_talent_booking\([^)]*\)\s+to authenticated;/,
    );
    expect(sql).toContain("Confirm you are 18 or older");
    expect(sql).toMatch(
      /grant execute on function public\.admin_list_content_reports\(text\) to service_role/,
    );
    expect(ratings).toMatch(
      /grant execute on function public\.admin_list_talent_reviews\(int\) to service_role/,
    );
  });

  it("only lets people review a booking that was completed", () => {
    expect(sql).toMatch(/status\s*<>\s*'completed'|status\s*!=\s*'completed'/);
  });

  it("never takes payment for bookings", () => {
    const code = (sql + ratings).replace(/--.*$/gm, "");
    expect(code).not.toMatch(/paynow|create_sale|payment_intent/i);
  });

  it("does not rank Discover by popularity", () => {
    const code = ratings.replace(/--.*$/gm, "");
    expect(code).not.toMatch(/popular|\bviews\b|view_count/i);
    const orderings = code.split("\n").filter((line) => /order by/i.test(line));
    expect(orderings.length).toBeGreaterThan(0);
    for (const line of orderings) expect(line).not.toMatch(/rating/i);
  });
});

describe("talent request copy", () => {
  it("uses no em dashes", () => {
    const files = [
      "src/components/talent/talent-requests.tsx",
      "src/components/talent/conversation-list.tsx",
      "src/routes/_authenticated/requests.tsx",
      "src/routes/_authenticated/messages.tsx",
      "src/routes/_authenticated/conversation.$id.tsx",
      "src/routes/admin/reports.tsx",
      ...readdirSync(join(process.cwd(), "src/lib/talent")).map((f) => `src/lib/talent/${f}`),
    ];
    for (const file of files) {
      expect(readFileSync(join(process.cwd(), file), "utf8"), file).not.toContain("—");
    }
  });
});
