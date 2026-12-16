import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { opportunityFacts } from "@/components/talent/opportunity-helpers";
import { CategorySelect } from "@/components/talent/project-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/lib/brand";
import { friendlyDate } from "@/lib/format";
import {
  FREE_TO_APPLY_NOTE,
  OPPORTUNITY_KINDS,
  OPPORTUNITY_KIND_LABEL,
  OPPORTUNITY_PAGE_SIZE,
  opportunitiesSearchSchema,
  type OpportunitiesSearch,
  type OpportunityList,
} from "@/lib/talent/opportunities.contract";
import { listPublicOpportunitiesFn } from "@/lib/talent/opportunities.functions";

const EMPTY: OpportunityList = { total: 0, opportunities: [] };

export const Route = createFileRoute("/opportunities")({
  validateSearch: (search: Record<string, unknown>) => opportunitiesSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    try {
      return { result: await listPublicOpportunitiesFn({ data: deps }), failed: false };
    } catch (error) {
      console.error("[businessos] opportunities", error);
      return { result: EMPTY, failed: true };
    }
  },
  head: () => {
    const title = `Sponsorships, grants and opportunities | ${BRAND.name}`;
    const description = `Sponsorships, grants, competitions, residencies and brand deals from organisations checked by the ${BRAND.name} team. Applying is always free.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: OpportunitiesPage,
});

function OpportunitiesPage() {
  const search = Route.useSearch();
  const { result, failed } = Route.useLoaderData();
  const navigate = useNavigate({ from: "/opportunities" });
  const [query, setQuery] = useState(search.q);
  const go = (patch: Partial<OpportunitiesSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch, page: patch.page ?? 1 }) });
  const pages = Math.max(1, Math.ceil(result.total / OPPORTUNITY_PAGE_SIZE));

  return (
    <CustomerShoppingShell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Opportunities for talent</h1>
          <p className="mt-1 text-muted-foreground">
            From organisations our team has checked. Newest first.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/my-organisation">Post an opportunity</Link>
        </Button>
      </div>

      <form
        className="mt-6 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          go({ q: query.trim() });
        }}
      >
        <Input
          value={query}
          maxLength={80}
          placeholder="Search, for example music grant or brand deal"
          aria-label="Search opportunities"
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="submit">Search</Button>
      </form>

      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:max-w-xl">
        <select
          aria-label="Kind of opportunity"
          className="h-9 rounded-md border border-border bg-background px-2"
          value={search.kind}
          onChange={(event) => go({ kind: event.target.value as OpportunitiesSearch["kind"] })}
        >
          <option value="">All kinds</option>
          {OPPORTUNITY_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {OPPORTUNITY_KIND_LABEL[kind]}
            </option>
          ))}
        </select>
        <CategorySelect
          value={search.category}
          emptyLabel="All categories"
          onChange={(category) => go({ category })}
        />
      </div>

      <p className="mt-4 text-xs text-muted-foreground">{FREE_TO_APPLY_NOTE}</p>

      {failed ? (
        <p className="mt-8 text-destructive">
          Opportunities could not be loaded. Please try again.
        </p>
      ) : result.opportunities.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-border p-6">
          <p className="font-medium">No open opportunities match yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Try another search. Organisations can post sponsorships, grants and brand deals once our
            team has checked them.
          </p>
        </div>
      ) : (
        <>
          <p className="mt-6 text-sm text-muted-foreground">
            {result.total} open {result.total === 1 ? "opportunity" : "opportunities"}
          </p>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {result.opportunities.map((opportunity) => (
              <li key={opportunity.id}>
                <Link
                  to="/opportunities/$id"
                  params={{ id: opportunity.id }}
                  className="block h-full rounded-xl border border-border p-4 transition-colors hover:border-foreground/30"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{opportunity.title}</p>
                    <Badge variant="outline">{OPPORTUNITY_KIND_LABEL[opportunity.kind]}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {opportunity.organisation.name} · Posted {friendlyDate(opportunity.created_at)}
                  </p>
                  <p className="mt-2 line-clamp-3 text-sm">{opportunity.description}</p>
                  {opportunity.offer ? (
                    <p className="mt-2 text-sm">
                      <span className="text-muted-foreground">They offer: </span>
                      {opportunity.offer}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs text-muted-foreground">
                    {opportunityFacts(opportunity).join(" · ")}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <nav className="mt-6 flex items-center gap-3" aria-label="Pages">
              <Button
                variant="outline"
                disabled={search.page <= 1}
                onClick={() => go({ page: search.page - 1 })}
              >
                Previous
              </Button>
              <span className="text-sm">
                Page {search.page} of {pages}
              </span>
              <Button
                variant="outline"
                disabled={search.page >= pages}
                onClick={() => go({ page: search.page + 1 })}
              >
                Next
              </Button>
            </nav>
          ) : null}
        </>
      )}
    </CustomerShoppingShell>
  );
}
