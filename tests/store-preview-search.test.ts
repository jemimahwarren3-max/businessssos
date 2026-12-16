import { describe, expect, it } from "vitest";
import { publicStoreSchema } from "@/lib/storefront/contract";
import { isStorePreviewFlag, parseStorePreviewSearch } from "@/lib/storefront/preview-search";
import { isDraftPreview, parsePlatformRoot, publicStoreRedirect } from "@/lib/storefront/host";

const root = parsePlatformRoot("https://mykwetuu.com");

describe("draft preview search", () => {
  it("treats quoted, numeric, and boolean preview flags as draft preview", () => {
    expect(isStorePreviewFlag("1")).toBe(true);
    expect(isStorePreviewFlag('"1"')).toBe(true);
    expect(isStorePreviewFlag(1)).toBe(true);
    expect(isStorePreviewFlag(true)).toBe(true);
    expect(isStorePreviewFlag("true")).toBe(true);
    expect(isStorePreviewFlag("0")).toBe(false);
    expect(isStorePreviewFlag(undefined)).toBe(false);
    expect(parseStorePreviewSearch({ preview: '"1"' })).toEqual({ preview: 1 });
    expect(parseStorePreviewSearch({ preview: "1" })).toEqual({ preview: 1 });
    expect(parseStorePreviewSearch({})).toEqual({});
  });

  it('keeps /store/grande?preview="1" on the platform host instead of redirecting', () => {
    const quoted = new URL("https://mykwetuu.com/store/grande?preview=%221%22");
    expect(isDraftPreview(quoted)).toBe(true);
    expect(publicStoreRedirect(quoted, root)).toBeNull();
    expect(
      publicStoreRedirect(new URL("https://mykwetuu.com/store/grande?preview=1"), root),
    ).toBeNull();
  });
});

describe("publicStoreSchema", () => {
  it("reads a draft shop payload that is missing theme, content, and paynow", () => {
    const parsed = publicStoreSchema.parse({
      slug: "grande",
      status: "draft",
      templateId: "grocery",
      storeName: "Grande",
      tagline: "",
      about: "",
      whatsapp: "",
      email: "",
      phone: "",
      address: "",
      logoUrl: null,
      accentColor: null,
      heroTitle: "",
      heroSubtitle: "",
      policies: "",
      hours: "",
      socials: { instagram: null, facebook: null, website: null, tiktok: null },
      currency: "USD",
      businessType: "grocery",
      delivery: {
        pickupEnabled: true,
        deliveryEnabled: false,
        flatFee: 0,
        freeOver: null,
        minimumOrder: 0,
        areas: "",
        estimate: "",
      },
      payments: {
        payOnPickup: true,
        payOnDelivery: false,
        quotes: false,
      },
      categories: [],
      products: [],
      preview: true,
    });
    expect(parsed.slug).toBe("grande");
    expect(parsed.payments.paynow).toBe(false);
    expect(parsed.theme.background).toMatch(/^#/);
    expect(parsed.content.announcement).toBe("");
  });

  it("still opens a published shop whose settings were saved only in part", () => {
    // Mirrors a storefront row written directly in SQL: socials left at the
    // column default {}, delivery with only pickupEnabled, payments without
    // payOnDelivery or quotes. Before the fix this blanked the whole shop with
    // "The shop data could not be read".
    const parsed = publicStoreSchema.parse({
      slug: "pay-safe-aa8a21d0",
      status: "published",
      templateId: "modern-minimal",
      storeName: "Payment Safety Shop",
      tagline: "",
      about: "",
      whatsapp: "",
      email: "",
      phone: "",
      address: "",
      logoUrl: null,
      accentColor: null,
      heroTitle: "",
      heroSubtitle: "",
      policies: "",
      hours: "",
      socials: {},
      currency: "USD",
      businessType: "retail",
      delivery: { pickupEnabled: true },
      payments: {
        payOnPickup: true,
        acceptPaynow: true,
        manualMethods: [
          {
            id: "ecocash-test",
            kind: "ecocash",
            enabled: true,
            accountName: "Test Seller",
            accountDetail: "0770000000",
            instructions: "Pay to test seller",
          },
        ],
      },
      categories: [],
      products: [],
    });
    expect(parsed.socials).toEqual({
      instagram: null,
      facebook: null,
      website: null,
      tiktok: null,
    });
    expect(parsed.delivery.pickupEnabled).toBe(true);
    expect(parsed.delivery.deliveryEnabled).toBe(false);
    expect(parsed.delivery.flatFee).toBe(0);
    expect(parsed.delivery.freeOver).toBeNull();
    expect(parsed.payments.payOnPickup).toBe(true);
    expect(parsed.payments.payOnDelivery).toBe(false);
    expect(parsed.payments.quotes).toBe(false);
    expect(parsed.payments.manualMethods).toHaveLength(1);
  });

  it("treats missing delivery, payments, and socials objects as empty settings", () => {
    const parsed = publicStoreSchema.parse({
      slug: "bare",
      status: "published",
      templateId: "modern-minimal",
      storeName: "Bare",
      logoUrl: null,
      accentColor: null,
      socials: null,
      currency: "USD",
      businessType: "retail",
      delivery: null,
      payments: null,
      categories: [],
      products: [],
    });
    expect(parsed.delivery.pickupEnabled).toBe(true);
    expect(parsed.payments.payOnPickup).toBe(false);
    expect(parsed.socials.website).toBeNull();
  });
});
