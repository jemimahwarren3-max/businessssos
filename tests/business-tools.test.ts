import { describe, expect, it } from "vitest";
import {
  BUSINESS_TOOL_PATHS,
  businessToolsEnabled,
  isBusinessToolPath,
  withoutBusinessTools,
} from "@/lib/business-tools";

describe("business tools switch", () => {
  const nav = [
    { to: "/dashboard" },
    { to: "/sales" },
    { to: "/services" },
    { to: "/bookings" },
    { to: "/cash-drawer" },
    { to: "/storefront" },
    { to: "/purchase-orders" },
  ];

  it("keeps every screen when the switch is on", () => {
    expect(withoutBusinessTools(nav, true)).toEqual(nav);
  });

  it("hides POS and back-office screens when the switch is off", () => {
    expect(withoutBusinessTools(nav, false).map((item) => item.to)).toEqual([
      "/dashboard",
      "/services",
      "/bookings",
      "/storefront",
    ]);
  });

  it("never hides talent-facing screens", () => {
    for (const path of [
      "/dashboard",
      "/services",
      "/bookings",
      "/storefront",
      "/online-orders",
      "/inventory",
      "/quotes",
      "/customers",
    ]) {
      expect(isBusinessToolPath(path)).toBe(false);
    }
  });

  it("treats an unknown value as on so merchants keep their screens", () => {
    expect(businessToolsEnabled(undefined)).toBe(true);
    expect(businessToolsEnabled(null)).toBe(true);
    expect(businessToolsEnabled(true)).toBe(true);
    expect(businessToolsEnabled(false)).toBe(false);
  });

  it("lists only routes that exist", async () => {
    const { readdirSync } = await import("node:fs");
    const routes = readdirSync("src/routes/_authenticated").map(
      (file) => "/" + file.replace(/\.tsx$/, ""),
    );
    for (const path of BUSINESS_TOOL_PATHS) expect(routes).toContain(path);
  });
});
