import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APPLICATION_STATUS_LABEL,
  FREE_TO_APPLY_NOTE,
  OPPORTUNITY_KIND_LABEL,
  OPPORTUNITY_STATUS_LABEL,
  ORGANISATION_KIND_LABEL,
  applicationDecisionSchema,
  applicationInputSchema,
  inviteInputSchema,
  opportunitiesSearch,
  opportunityInputSchema,
  organisationInputSchema,
} from "@/lib/talent/opportunities.contract";
import { SUBJECT_KIND_LABEL } from "@/lib/talent/talent.contract";

const sql = readFileSync(
  join(process.cwd(), "supabase/migrations/20261216140000_talent_opportunities.sql"),
  "utf8",
);
const id = "11111111-1111-4111-8111-111111111111";

const organisation = {
  slug: "Gweru-Arts",
  name: "Gweru Arts Trust",
  kind: "ngo",
  about: "",
  website: "https://gweruarts.org",
  city: "Gweru",
  country: "Zimbabwe",
  contactEmail: "",
  publish: true,
  adultConfirmed: true,
};

const opportunity = {
  opportunityId: null,
  kind: "grant",
  title: "Young artist grant",
  description: "A grant for three young visual artists in the Midlands to make new work.",
  eligibility: "",
  offer: "Up to 500 USD each, paid by the Trust",
  categorySlug: "",
  city: "Gweru",
  workMode: "both",
  applyBy: "",
  freeToApply: true,
};

describe("organisation and opportunity inputs", () => {
  it("lowercases the page link and needs an adult who can act for it", () => {
    expect(organisationInputSchema.parse(organisation).slug).toBe("gweru-arts");
    expect(
      organisationInputSchema.safeParse({ ...organisation, adultConfirmed: false }).success,
    ).toBe(false);
    expect(organisationInputSchema.safeParse({ ...organisation, slug: "ab" }).success).toBe(false);
    expect(organisationInputSchema.safeParse({ ...organisation, website: "gweru" }).success).toBe(
      false,
    );
    expect(
      organisationInputSchema.safeParse({ ...organisation, contactEmail: "nope" }).success,
    ).toBe(false);
  });

  it("needs the free to apply promise, a title and a real description", () => {
    expect(opportunityInputSchema.parse(opportunity).applyBy).toBeNull();
    expect(opportunityInputSchema.safeParse({ ...opportunity, freeToApply: false }).success).toBe(
      false,
    );
    expect(opportunityInputSchema.safeParse({ ...opportunity, title: "Gra" }).success).toBe(false);
    expect(opportunityInputSchema.safeParse({ ...opportunity, description: "Grant" }).success).toBe(
      false,
    );
    expect(opportunityInputSchema.safeParse({ ...opportunity, kind: "loan" }).success).toBe(false);
  });

  it("needs a real pitch and only known decisions", () => {
    const pitch = "I make portraits of Midlands musicians and want to grow it.";
    expect(
      applicationInputSchema.safeParse({ opportunityId: id, businessId: id, pitch }).success,
    ).toBe(true);
    expect(
      applicationInputSchema.safeParse({ opportunityId: id, businessId: id, pitch: "Me" }).success,
    ).toBe(false);
    expect(
      applicationDecisionSchema.safeParse({ applicationId: id, status: "selected" }).success,
    ).toBe(true);
    expect(applicationDecisionSchema.safeParse({ applicationId: id, status: "paid" }).success).toBe(
      false,
    );
  });

  it("takes a pasted profile link for an invite", () => {
    expect(
      inviteInputSchema.parse({
        opportunityId: id,
        talentSlug: "https://kwetuu.com/talent/Tanaka-Photo?ref=x",
      }).talentSlug,
    ).toBe("tanaka-photo");
    expect(
      inviteInputSchema.parse({ opportunityId: id, talentSlug: "tanaka-photo" }).talentSlug,
    ).toBe("tanaka-photo");
  });

  it("has search defaults for links", () => {
    expect(opportunitiesSearch()).toEqual({ q: "", kind: "", category: "", page: 1 });
  });
});

describe("opportunity wording", () => {
  it("uses no em dashes and says applying is free", () => {
    const labels = [
      ...Object.values(OPPORTUNITY_KIND_LABEL),
      ...Object.values(OPPORTUNITY_STATUS_LABEL),
      ...Object.values(APPLICATION_STATUS_LABEL),
      ...Object.values(ORGANISATION_KIND_LABEL),
      ...Object.values(SUBJECT_KIND_LABEL),
      FREE_TO_APPLY_NOTE,
    ];
    for (const label of labels) expect(label).not.toContain("—");
    expect(FREE_TO_APPLY_NOTE).toMatch(/free/i);
  });
});

describe("opportunity migration", () => {
  it("keeps tables private and never holds money", () => {
    for (const table of [
      "organisation_profiles",
      "opportunities",
      "opportunity_applications",
      "opportunity_invites",
    ]) {
      expect(sql).toMatch(new RegExp(`alter table public\\.${table} enable row level security`));
    }
    expect(sql).not.toMatch(/disable row level security/i);
    expect(sql).not.toMatch(/drop table/i);
    expect(sql).not.toMatch(/payment_status|paynow|amount numeric/i);
  });

  it("only shows opportunities from checked, published organisations", () => {
    expect(sql).toMatch(/o\.is_published and o\.verified_at is not null/);
    expect(sql).toMatch(/where public\.opportunity_is_public\(op\)/);
    expect(sql).toMatch(/order by m\.created_at desc/);
  });

  it("removes the check when the organisation name changes", () => {
    expect(sql).toMatch(/verified_at = case when btrim\(_name\) <> _existing\.name then null/);
  });

  it("only lets signed-in users apply, and admins check and hide", () => {
    expect(sql).toMatch(
      /revoke all on function public\.apply_to_opportunity\(uuid, uuid, text\) from public, anon;/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.admin_set_organisation_verified\(uuid, boolean, text, uuid\)\s*to service_role;/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.admin_set_opportunity_hidden\(uuid, boolean, text\) to service_role;/,
    );
  });

  it("can run twice", () => {
    expect(sql).toMatch(/drop trigger if exists opportunities_updated/);
    expect(sql).toMatch(/drop policy if exists opportunities_owner/);
    expect(sql).toMatch(/create table if not exists public\.opportunity_applications/);
  });
});
