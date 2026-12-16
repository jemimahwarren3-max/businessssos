import { WORK_MODE_LABEL, formatBudget, type PublicProject } from "@/lib/talent/talent.contract";

export function todayIso(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export const MONEY_NOTE = `Payment is agreed directly between you and the person you book. Kwetuu does not take payments for bookings.`;
export const COMMERCE_MONEY_NOTE = `Payment is agreed directly between you and the talent. Kwetuu does not take or hold payments. The talent records your payment once they receive it.`;

export const PROJECT_MONEY_NOTE =
  "Budgets are a guide. You agree the price and pay each other directly. Kwetuu does not take or hold payments for projects.";

export function projectFacts(project: PublicProject): string[] {
  const facts = [formatBudget(project.budget_min, project.budget_max, project.currency)];
  facts.push(WORK_MODE_LABEL[project.work_mode]);
  if (project.city) facts.push(project.city);
  if (project.category_name) facts.push(project.category_name);
  if (project.apply_by) facts.push(`Apply by ${project.apply_by}`);
  return facts;
}
