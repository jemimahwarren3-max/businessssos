import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TALENT_CATEGORIES } from "@/lib/talent-categories";

const migration = readFileSync("supabase/migrations/20261216091000_talent_categories.sql", "utf8");

describe("talent categories", () => {
  const all = TALENT_CATEGORIES.flatMap((c) => [c, ...c.subcategories]);

  it("has the 16 main categories from the product brief", () => {
    expect(TALENT_CATEGORIES).toHaveLength(16);
  });

  it("gives every category a unique, URL-safe slug", () => {
    const slugs = all.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("gives every main category at least four subcategories", () => {
    for (const c of TALENT_CATEGORIES) expect(c.subcategories.length).toBeGreaterThanOrEqual(4);
  });

  it("seeds every category in the migration", () => {
    for (const c of all) expect(migration).toContain(`'${c.slug}'`);
  });

  it("keeps the table public-read only", () => {
    expect(migration).toContain("enable row level security");
    expect(migration).toContain("grant select on public.talent_categories to anon, authenticated");
    expect(migration).not.toMatch(/grant (insert|update|delete|all)[^;]*talent_categories/i);
  });

  it("uses no em dashes in names", () => {
    for (const c of all) expect(c.name).not.toContain("—");
  });
});
