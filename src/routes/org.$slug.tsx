import { createFileRoute, Link } from "@tanstack/react-router";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { opportunityFacts } from "@/components/talent/opportunity-helpers";
import { ReportButton } from "@/components/talent/talent-requests";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import { friendlyDate } from "@/lib/format";
import {
  FREE_TO_APPLY_NOTE,
  ORGANISATION_KIND_LABEL,
  opportunitiesSearch,
} from "@/lib/talent/opportunities.contract";
import { getPublicOrganisationFn } from "@/lib/talent/opportunities.functions";

export const Route = createFileRoute("/org/$slug")({
  loader: async ({ params }) => {
    try {
      return { org: await getPublicOrganisationFn({ data: { slug: params.slug } }) };
    } catch (error) {
      console.error("[businessos] organisation", error);
      return { org: null };
    }
  },
  head: ({ loaderData }) => {
    const org = loaderData?.org;
    const title = org ? `${org.name} | ${BRAND.name}` : `Organisation | ${BRAND.name}`;
    const description = org?.about
      ? org.about.slice(0, 155)
      : `Organisations offering opportunities to talent on ${BRAND.name}.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: OrganisationPage,
});

function OrganisationPage() {
  const { org } = Route.useLoaderData();

  if (!org) {
    return (
      <CustomerShoppingShell>
        <h1 className="text-2xl font-bold">This organisation is not available</h1>
        <p className="mt-2 text-muted-foreground">
          The link may be wrong, or the page was taken down.
        </p>
        <Button asChild className="mt-4">
          <Link to="/opportunities" search={opportunitiesSearch()}>
            See open opportunities
          </Link>
        </Button>
      </CustomerShoppingShell>
    );
  }

  return (
    <CustomerShoppingShell>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold">{org.name}</h1>
        {org.verified ? <Badge>Checked by {BRAND.name}</Badge> : null}
      </div>
      <p className="mt-1 text-muted-foreground">
        {ORGANISATION_KIND_LABEL[org.kind]}
        {[org.city, org.country].filter(Boolean).length
          ? ` · ${[org.city, org.country].filter(Boolean).join(", ")}`
          : ""}
      </p>
      {org.website ? (
        <p className="mt-1 text-sm">
          <a
            href={org.website}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="underline"
          >
            {org.website.replace(/^https?:\/\//, "")}
          </a>
        </p>
      ) : null}
      {!org.verified ? (
        <p className="mt-3 rounded-lg border border-border p-3 text-sm text-muted-foreground">
          Our team has not checked this organisation yet, so its opportunities are not shown.
        </p>
      ) : org.verified_at ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Checked on {friendlyDate(org.verified_at)}. A check is not a guarantee, so never pay to
          apply.
        </p>
      ) : null}
      {org.about ? <div className="mt-6 max-w-2xl whitespace-pre-line">{org.about}</div> : null}

      <h2 className="mt-8 text-lg font-semibold">Open opportunities</h2>
      <p className="mt-1 text-xs text-muted-foreground">{FREE_TO_APPLY_NOTE}</p>
      {org.opportunities.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nothing open right now.</p>
      ) : (
        <ul className="mt-3 grid gap-3 md:grid-cols-2">
          {org.opportunities.map((opportunity) => (
            <li key={opportunity.id}>
              <Link
                to="/opportunities/$id"
                params={{ id: opportunity.id }}
                className="block h-full rounded-xl border border-border p-4 transition-colors hover:border-foreground/30"
              >
                <p className="font-semibold">{opportunity.title}</p>
                <p className="mt-2 line-clamp-3 text-sm">{opportunity.description}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {opportunityFacts(opportunity).join(" · ")}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-8">
        <ReportButton
          targetKind="organisation"
          targetId={org.id}
          label="Report this organisation"
          redirectPath={`/org/${org.slug}`}
        />
      </div>
    </CustomerShoppingShell>
  );
}
