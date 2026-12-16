import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PROJECT_STATUS_LABEL,
  PROPOSAL_STATUS_LABEL,
  SUBJECT_KIND_LABEL,
  formatBudget,
  projectInputSchema,
  projectsSearch,
  proposalDecisionSchema,
  proposalInputSchema,
} from "@/lib/talent/talent.contract";

const sql = readFileSync(
  join(process.cwd(), "supabase/migrations/20261216130000_talent_projects.sql"),
  "utf8",
);
const id = "11111111-1111-4111-8111-111111111111";

const project = {
  projectId: null,
  organisationName: "Gweru Arts Trust",
  title: "Logo for a festival",
  description: "A bright logo for a three day arts festival in Gweru next March.",
  categorySlug: "",
  city: "Gweru",
  workMode: "remote",
  budgetMin: "100",
  budgetMax: "200",
  currency: "USD",
  applyBy: "",
  startsOn: null,
  adultConfirmed: true,
};

describe("project inputs", () => {
  it("accepts a full project and turns empty budget and dates into null", () => {
    const parsed = projectInputSchema.parse({ ...project, budgetMin: "", budgetMax: "" });
    expect(parsed.budgetMin).toBeNull();
    expect(parsed.applyBy).toBeNull();
    expect(projectInputSchema.parse(project).budgetMax).toBe(200);
  });

  it("needs an adult, a title, a real description and a budget in order", () => {
    expect(projectInputSchema.safeParse({ ...project, adultConfirmed: false }).success).toBe(false);
    expect(projectInputSchema.safeParse({ ...project, title: "Logo" }).success).toBe(false);
    expect(projectInputSchema.safeParse({ ...project, description: "A logo" }).success).toBe(false);
    expect(projectInputSchema.safeParse({ ...project, budgetMin: "300" }).success).toBe(false);
    expect(projectInputSchema.safeParse({ ...project, budgetMin: "-5" }).success).toBe(false);
    expect(projectInputSchema.safeParse({ ...project, currency: "EUR" }).success).toBe(false);
  });

  it("needs a real message for a proposal and only known decisions", () => {
    const proposal = {
      projectId: id,
      businessId: id,
      message: "I can do this with three concepts and two rounds of changes.",
      price: "",
      timeline: "",
    };
    expect(proposalInputSchema.parse(proposal).price).toBeNull();
    expect(proposalInputSchema.safeParse({ ...proposal, message: "I can" }).success).toBe(false);
    expect(proposalDecisionSchema.safeParse({ proposalId: id, status: "hired" }).success).toBe(
      true,
    );
    expect(proposalDecisionSchema.safeParse({ proposalId: id, status: "paid" }).success).toBe(
      false,
    );
  });

  it("has search defaults for links", () => {
    expect(projectsSearch()).toEqual({ q: "", category: "", mode: "", page: 1 });
  });
});

describe("project wording", () => {
  it("shows budgets plainly", () => {
    expect(formatBudget(null, null, "USD")).toBe("Budget open to proposals");
    expect(formatBudget(100, null, "USD")).toMatch(/^From /);
    expect(formatBudget(null, 50, "USD")).toMatch(/^Up to /);
    expect(formatBudget(100, 200, "USD")).toMatch(/ to /);
  });

  it("uses no em dashes in labels", () => {
    const labels = [
      ...Object.values(PROJECT_STATUS_LABEL),
      ...Object.values(PROPOSAL_STATUS_LABEL),
      ...Object.values(SUBJECT_KIND_LABEL),
    ];
    for (const label of labels) expect(label).not.toContain("—");
  });
});

describe("project migration", () => {
  it("keeps tables private and never holds money", () => {
    expect(sql).toMatch(/alter table public\.talent_projects enable row level security/);
    expect(sql).toMatch(/alter table public\.project_proposals enable row level security/);
    expect(sql).toMatch(
      /revoke all on public\.talent_projects, public\.project_proposals from anon/,
    );
    expect(sql).not.toMatch(/disable row level security/i);
    expect(sql).not.toMatch(/drop table/i);
    expect(sql).not.toMatch(/payment_status|paynow/i);
  });

  it("orders public projects by newest first, never popularity", () => {
    expect(sql).toMatch(/order by m\.created_at desc/);
    expect(sql).not.toMatch(/order by[^;]*proposal_count/);
  });

  it("only lets signed-in users post and propose, and admins hide", () => {
    expect(sql).toMatch(
      /revoke all on function public\.save_talent_project\([^)]*\)\s*from public, anon;/,
    );
    expect(sql).toMatch(
      /revoke all on function public\.submit_project_proposal\([^)]*\)\s*from public, anon;/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.admin_set_project_hidden\(uuid, boolean, text\) to service_role;/,
    );
  });

  it("can run twice", () => {
    expect(sql).toMatch(/drop trigger if exists talent_projects_updated/);
    expect(sql).toMatch(/drop policy if exists talent_projects_owner/);
    expect(sql).toMatch(/create table if not exists public\.project_proposals/);
  });
});
