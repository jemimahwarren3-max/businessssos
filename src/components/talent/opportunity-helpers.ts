import {
  OPPORTUNITY_KIND_LABEL,
  type PublicOpportunity,
} from "@/lib/talent/opportunities.contract";
import { WORK_MODE_LABEL } from "@/lib/talent/talent.contract";

// One line of plain facts for an opportunity card. The offer is shown apart,
// labelled as the organisation's own words, never as a figure we vouch for.
export function opportunityFacts(opportunity: PublicOpportunity): string[] {
  const facts: string[] = [OPPORTUNITY_KIND_LABEL[opportunity.kind]];
  facts.push(WORK_MODE_LABEL[opportunity.work_mode]);
  if (opportunity.city) facts.push(opportunity.city);
  if (opportunity.category_name) facts.push(opportunity.category_name);
  if (opportunity.apply_by) facts.push(`Apply by ${opportunity.apply_by}`);
  return facts;
}
