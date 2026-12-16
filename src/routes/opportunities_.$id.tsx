import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { opportunityFacts } from "@/components/talent/opportunity-helpers";
import { ReportButton } from "@/components/talent/talent-requests";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSignedIn } from "@/hooks/use-signed-in";
import { BRAND } from "@/lib/brand";
import { getWorkspace } from "@/lib/business.functions";
import { friendlyDate, readableError } from "@/lib/format";
import {
  APPLICATION_STATUS_LABEL,
  FREE_TO_APPLY_NOTE,
  OPPORTUNITY_STATUS_LABEL,
  ORGANISATION_KIND_LABEL,
  opportunitiesSearch,
  type OpportunityDetail,
} from "@/lib/talent/opportunities.contract";
import {
  applyToOpportunityFn,
  getOpportunityForViewerFn,
  getPublicOpportunityFn,
} from "@/lib/talent/opportunities.functions";

export const Route = createFileRoute("/opportunities_/$id")({
  loader: async ({ params }) => {
    try {
      return {
        opportunity: await getPublicOpportunityFn({ data: { opportunityId: params.id } }),
      };
    } catch (error) {
      console.error("[businessos] opportunity", error);
      return { opportunity: null };
    }
  },
  head: ({ loaderData }) => {
    const opportunity = loaderData?.opportunity;
    const title = opportunity
      ? `${opportunity.title} | ${BRAND.name}`
      : `Opportunity | ${BRAND.name}`;
    const description = opportunity
      ? opportunity.description.slice(0, 155)
      : `Opportunities for talent on ${BRAND.name}.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: OpportunityPage,
});

function ApplicationForm({
  opportunity,
  businessId,
  onSent,
}: {
  opportunity: OpportunityDetail;
  businessId: string;
  onSent: () => void;
}) {
  const apply = useServerFn(applyToOpportunityFn);
  const [pitch, setPitch] = useState("");
  const [needsProfile, setNeedsProfile] = useState(false);
  const mutation = useMutation({
    mutationFn: () => apply({ data: { opportunityId: opportunity.id, businessId, pitch } }),
    onSuccess: () => {
      toast.success("Application sent. You can follow it in Applications.");
      setPitch("");
      onSent();
    },
    onError: (error) => {
      const text = readableError(error as Error, "Your application was not sent.");
      if (/publish your talent profile/i.test(text)) setNeedsProfile(true);
      toast.error(text);
    },
  });

  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <h2 className="font-semibold">Apply</h2>
      <div className="space-y-1.5">
        <Label htmlFor="application-pitch">Why you are a good fit</Label>
        <Textarea
          id="application-pitch"
          rows={5}
          maxLength={3000}
          value={pitch}
          placeholder="Your work so far, how you meet what they ask for, and what you would do with it."
          onChange={(event) => setPitch(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          At least 30 characters. They also see your talent profile.
        </p>
      </div>
      <p className="text-xs text-muted-foreground">{FREE_TO_APPLY_NOTE}</p>
      {needsProfile ? (
        <p className="text-sm">
          <Link to="/profile" className="underline">
            Finish and publish your talent profile
          </Link>{" "}
          first, then come back to apply.
        </p>
      ) : null}
      <Button
        disabled={pitch.trim().length < 30 || mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? "Sending" : "Send application"}
      </Button>
    </div>
  );
}

function ViewerPanel({ opportunity }: { opportunity: OpportunityDetail }) {
  const signedIn = useSignedIn();
  const queryClient = useQueryClient();
  const fetchViewer = useServerFn(getOpportunityForViewerFn);
  const fetchWorkspace = useServerFn(getWorkspace);
  const viewer = useQuery({
    queryKey: ["opportunity-viewer", opportunity.id],
    queryFn: () => fetchViewer({ data: { opportunityId: opportunity.id } }),
    enabled: signedIn === true,
    retry: false,
  });
  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace(),
    enabled: signedIn === true,
    retry: false,
    staleTime: 300_000,
  });

  if (signedIn === false) {
    return (
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm">Sign in with your talent account to apply.</p>
        <Button asChild className="mt-3">
          <Link
            to="/auth"
            search={{ mode: "signin", redirect: `/opportunities/${opportunity.id}` }}
          >
            Sign in
          </Link>
        </Button>
      </div>
    );
  }
  if (signedIn === undefined || viewer.isLoading || workspace.isLoading) return null;

  const view = viewer.data ?? opportunity;
  if (view.is_owner) {
    return (
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm">This is your opportunity.</p>
        <Button asChild className="mt-3" variant="outline">
          <Link to="/my-organisation">See applications</Link>
        </Button>
      </div>
    );
  }
  const business = workspace.data?.business ?? null;
  const mine = business
    ? view.my_applications.find((application) => application.business_id === business.id)
    : undefined;

  if (mine && mine.status !== "withdrawn") {
    return (
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm">You applied. Status: {APPLICATION_STATUS_LABEL[mine.status]}.</p>
        <Button asChild className="mt-3" variant="outline">
          <Link to="/applications">Open Applications</Link>
        </Button>
      </div>
    );
  }
  if (!view.accepting) {
    return (
      <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
        This opportunity is not taking applications.
      </p>
    );
  }
  if (!business) {
    return (
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm">Create a talent profile to apply.</p>
        <Button asChild className="mt-3">
          <Link to="/signup">Create your profile</Link>
        </Button>
      </div>
    );
  }
  return (
    <ApplicationForm
      opportunity={view}
      businessId={business.id}
      onSent={() =>
        void queryClient.invalidateQueries({ queryKey: ["opportunity-viewer", opportunity.id] })
      }
    />
  );
}

function OpportunityPage() {
  const { opportunity } = Route.useLoaderData();

  if (!opportunity) {
    return (
      <CustomerShoppingShell>
        <h1 className="text-2xl font-bold">This opportunity is not available</h1>
        <p className="mt-2 text-muted-foreground">
          The link may be wrong, or the opportunity was taken down.
        </p>
        <Button asChild className="mt-4">
          <Link to="/opportunities" search={opportunitiesSearch()}>
            See open opportunities
          </Link>
        </Button>
      </CustomerShoppingShell>
    );
  }
  const org = opportunity.organisation;

  return (
    <CustomerShoppingShell>
      <Link to="/opportunities" search={opportunitiesSearch()} className="text-sm underline">
        All opportunities
      </Link>
      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <article>
          <h1 className="text-2xl font-bold">{opportunity.title}</h1>
          <p className="mt-1 text-muted-foreground">
            <Link to="/org/$slug" params={{ slug: org.slug }} className="underline">
              {org.name}
            </Link>{" "}
            · Posted {friendlyDate(opportunity.created_at)} ·{" "}
            {OPPORTUNITY_STATUS_LABEL[opportunity.status]}
          </p>
          <p className="mt-3 text-sm">{opportunityFacts(opportunity).join(" · ")}</p>
          {opportunity.offer ? (
            <div className="mt-4 rounded-xl border border-border p-4">
              <p className="text-xs text-muted-foreground">What {org.name} says they offer</p>
              <p className="mt-1">{opportunity.offer}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                This is agreed and paid directly by {org.name}. {BRAND.name} does not hold or pay
                it.
              </p>
            </div>
          ) : null}
          <div className="mt-6 whitespace-pre-line">{opportunity.description}</div>
          {opportunity.eligibility ? (
            <>
              <h2 className="mt-6 font-semibold">Who can apply</h2>
              <div className="mt-2 whitespace-pre-line">{opportunity.eligibility}</div>
            </>
          ) : null}
          <div className="mt-8">
            <ReportButton
              targetKind="opportunity"
              targetId={opportunity.id}
              label="Report this opportunity"
              redirectPath={`/opportunities/${opportunity.id}`}
            />
          </div>
        </article>
        <aside className="space-y-4">
          <ViewerPanel opportunity={opportunity} />
          <div className="rounded-xl border border-border p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{org.name}</p>
              {org.verified ? <Badge>Checked by {BRAND.name}</Badge> : null}
            </div>
            <p className="text-muted-foreground">
              {ORGANISATION_KIND_LABEL[org.kind]}
              {org.city ? ` · ${org.city}` : ""}
            </p>
            {org.verified && org.verified_at ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Our team checked this organisation on {friendlyDate(org.verified_at)}. A check is
                not a guarantee, so never pay to apply.
              </p>
            ) : null}
          </div>
        </aside>
      </div>
    </CustomerShoppingShell>
  );
}
