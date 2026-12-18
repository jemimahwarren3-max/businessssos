import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createTalentBusinessSchema } from "@/lib/business.schemas";
import { HOME_SEO } from "@/lib/brand";

describe("talent-first entry points", () => {
  it("validates the talent quick start", () => {
    expect(createTalentBusinessSchema.safeParse({ name: "Tari", city: "Gweru" }).success).toBe(
      true,
    );
    expect(createTalentBusinessSchema.safeParse({ name: "T", city: "Gweru" }).success).toBe(false);
    expect(createTalentBusinessSchema.safeParse({ name: "Tari", city: "" }).success).toBe(false);
  });

  it("leads the home page and SEO with talent, keeping stores secondary", () => {
    const home = readFileSync("src/routes/index.tsx", "utf8");
    expect(HOME_SEO.title).toContain("talent");
    expect(home.indexOf("TalentSearchBox />")).toBeLessThan(home.indexOf("Browse stores"));
    expect(home).toContain("discoverSearch({ category: category.slug })");
    expect(home).not.toMatch(/\u2014/);
  });

  it("asks new accounts what brought them before any shop wizard", () => {
    const onboarding = readFileSync("src/routes/_authenticated/onboarding.tsx", "utf8");
    expect(onboarding).toContain('useState<"choose" | "talent" | "shop">("choose")');
    expect(onboarding).toContain("createTalentBusiness");
    expect(onboarding).toContain('navigate({ to: "/profile", replace: true })');
    expect(onboarding).toContain('to="/my-organisation"');
  });

  it("turns business tools on only for shops made in the store wizard", () => {
    const fns = readFileSync("src/lib/business.functions.ts", "utf8");
    const server = readFileSync("src/lib/business.server.ts", "utf8");
    expect(fns).toContain("businessTools: true");
    expect(server).toContain("{ businessTools: false }");
  });

  it("gives talent a home on the dashboard instead of sales figures", () => {
    const dashboard = readFileSync("src/routes/_authenticated/dashboard.tsx", "utf8");
    expect(dashboard).toContain("<TalentHome businessId=");
    expect(dashboard).toContain("enabled: Boolean(businessId) && toolsEnabled");
  });
});
