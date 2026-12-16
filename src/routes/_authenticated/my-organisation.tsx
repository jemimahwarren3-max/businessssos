import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { opportunityFacts } from "@/components/talent/opportunity-helpers";
import { OpportunityForm, OrganisationForm } from "@/components/talent/organisation-forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { friendlyDate, readableError } from "@/lib/format";
import { discoverSearch } from "@/lib/talent/talent.contract";
import {
  APPLICATION_STATUS_LABEL,
  OPPORTUNITY_STATUS_LABEL,
  ORGANISATION_KIND_LABEL,
  type MyOpportunities,
} from "@/lib/talent/opportunities.contract";
import {
  decideApplicationFn,
  getMyOpportunitiesFn,
  getMyOrganisationFn,
  inviteTalentFn,
  setOpportunityStatusFn,
} from "@/lib/talent/opportunities.functions";

export const Route = createFileRoute("/_authenticated/my-organisation")({
  head: () => ({ meta: [{ title: "My organisation | Kwetuu" }] }),
  component: MyOrganisationPage,
});

type Opportunity = MyOpportunities[number];
type Application = Opportunity["applications"][number];

const ORG_KEY = ["my-organisation"] as const;
const OPPS_KEY = ["my-opportunities"] as const;

function ApplicationRow({
  application,
  opportunity,
  refresh,
}: {
  application: Application;
  opportunity: Opportunity;
  refresh: () => void;
}) {
  const decide = useServerFn(decideApplicationFn);
  const mutation = useMutation({
    mutationFn: (status: "shortlisted" | "declined" | "selected") =>
      decide({ data: { applicationId: application.id, status } }),
    onSuccess: () => {
      toast.success("Application updated.");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "That did not work.")),
  });
  const open = application.status === "submitted" || application.status === "shortlisted";
  const active = opportunity.status !== "cancelled" && !opportunity.hidden;

  return (
    <li className="rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {application.talent_slug ? (
              <Link
                to="/talent/$slug"
                params={{ slug: application.talent_slug }}
                className="underline"
              >
                {application.talent_name}
              </Link>
            ) : (
              application.talent_name
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            {friendlyDate(application.created_at)} · {APPLICATION_STATUS_LABEL[application.status]}
          </p>
        </div>
        {application.conversation_id ? (
          <Button asChild size="sm" variant="outline">
            <Link to="/conversation/$id" params={{ id: application.conversation_id }}>
              Messages
            </Link>
          </Button>
        ) : null}
      </div>
      <p className="mt-2 whitespace-pre-line text-sm">{application.pitch}</p>
      {open && active ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {application.status === "submitted" ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("shortlisted")}
            >
              Shortlist
            </Button>
          ) : null}
          <Button
            size="sm"
            disabled={mutation.isPending}
            onClick={() => {
              if (
                window.confirm(
                  `Select ${application.talent_name}? They are told straight away. You agree the next steps directly.`,
                )
              )
                mutation.mutate("selected");
            }}
          >
            Select
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate("declined")}
          >
            Decline
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function InviteForm({ opportunity, refresh }: { opportunity: Opportunity; refresh: () => void }) {
  const invite = useServerFn(inviteTalentFn);
  const [talentSlug, setTalentSlug] = useState("");
  const [note, setNote] = useState("");
  const mutation = useMutation({
    mutationFn: () => invite({ data: { opportunityId: opportunity.id, talentSlug, note } }),
    onSuccess: () => {
      toast.success("Invite sent. They will see it in their Applications.");
      setTalentSlug("");
      setNote("");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "The invite was not sent.")),
  });

  return (
    <div className="mt-4 space-y-2 rounded-lg border border-dashed border-border p-3">
      <p className="text-sm font-medium">Invite a talent to apply</p>
      <p className="text-xs text-muted-foreground">
        Paste their profile link or the name at the end of it, for example tanaka-photo. Find talent
        in{" "}
        <Link to="/discover" search={discoverSearch()} className="underline">
          Discover
        </Link>
        .
      </p>
      <div className="grid gap-2 sm:grid-cols-[14rem_1fr_auto]">
        <Input
          aria-label="Talent profile link"
          maxLength={200}
          value={talentSlug}
          placeholder="tanaka-photo"
          onChange={(e) => setTalentSlug(e.target.value)}
        />
        <Input
          aria-label="Short note"
          maxLength={500}
          value={note}
          placeholder="Short note (optional)"
          onChange={(e) => setNote(e.target.value)}
        />
        <Button
          disabled={talentSlug.trim().length < 3 || mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          Invite
        </Button>
      </div>
    </div>
  );
}

function OpportunityCard({
  opportunity,
  verified,
  onEdit,
  refresh,
}: {
  opportunity: Opportunity;
  verified: boolean;
  onEdit: () => void;
  refresh: () => void;
}) {
  const setStatus = useServerFn(setOpportunityStatusFn);
  const mutation = useMutation({
    mutationFn: (status: "open" | "closed" | "awarded" | "cancelled") =>
      setStatus({ data: { opportunityId: opportunity.id, status } }),
    onSuccess: () => {
      toast.success("Opportunity updated.");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "That did not work.")),
  });
  const [showDeclined, setShowDeclined] = useState(false);
  const shown = opportunity.applications.filter(
    (application) => showDeclined || application.status !== "declined",
  );
  const declinedCount = opportunity.applications.length - shown.length;
  const live = verified && opportunity.status === "open" && !opportunity.hidden;

  return (
    <li className="rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            to="/opportunities/$id"
            params={{ id: opportunity.id }}
            className="font-semibold underline"
          >
            {opportunity.title}
          </Link>
          <p className="text-sm text-muted-foreground">
            Posted {friendlyDate(opportunity.created_at)} ·{" "}
            {OPPORTUNITY_STATUS_LABEL[opportunity.status]}
            {opportunity.hidden ? " · Hidden by our team after a report" : ""}
            {!verified && opportunity.status === "open" ? " · Waiting for our check" : ""}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {opportunityFacts(opportunity).join(" · ")}
            {opportunity.invites > 0 ? ` · ${opportunity.invites} invited` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {opportunity.status === "open" ? (
            <>
              <Button size="sm" variant="outline" onClick={onEdit}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => mutation.mutate("closed")}
              >
                Stop applications
              </Button>
            </>
          ) : null}
          {opportunity.status === "closed" ? (
            <Button
              size="sm"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("open")}
            >
              Take applications again
            </Button>
          ) : null}
          {opportunity.status === "open" || opportunity.status === "closed" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      "Mark this opportunity as awarded? It stops taking applications.",
                    )
                  )
                    mutation.mutate("awarded");
                }}
              >
                Mark awarded
              </Button>
              {opportunity.status === "open" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={mutation.isPending}
                  onClick={() => {
                    if (window.confirm("Cancel this opportunity? Talent will no longer see it."))
                      mutation.mutate("cancelled");
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      {live ? <InviteForm opportunity={opportunity} refresh={refresh} /> : null}
      <h3 className="mt-4 text-sm font-semibold">
        Applications ({opportunity.applications.length})
      </h3>
      {opportunity.applications.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No applications yet.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {shown.map((application) => (
            <ApplicationRow
              key={application.id}
              application={application}
              opportunity={opportunity}
              refresh={refresh}
            />
          ))}
        </ul>
      )}
      {declinedCount > 0 ? (
        <button
          type="button"
          className="mt-2 text-xs text-muted-foreground underline"
          onClick={() => setShowDeclined(true)}
        >
          Show {declinedCount} declined
        </button>
      ) : null}
    </li>
  );
}

function MyOrganisationPage() {
  const queryClient = useQueryClient();
  const fetchOrg = useServerFn(getMyOrganisationFn);
  const fetchOpps = useServerFn(getMyOpportunitiesFn);
  const org = useQuery({ queryKey: ORG_KEY, queryFn: () => fetchOrg() });
  const opps = useQuery({
    queryKey: OPPS_KEY,
    queryFn: () => fetchOpps(),
    enabled: Boolean(org.data),
  });
  const [editingOrg, setEditingOrg] = useState(false);
  const [editing, setEditing] = useState<Opportunity | "new" | null>(null);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ORG_KEY });
    void queryClient.invalidateQueries({ queryKey: OPPS_KEY });
  };

  if (org.isLoading) {
    return (
      <CustomerShoppingShell>
        <Skeleton className="h-40" />
      </CustomerShoppingShell>
    );
  }
  if (org.error) {
    return (
      <CustomerShoppingShell>
        <p className="text-sm text-destructive">
          {readableError(org.error as Error, "Your organisation could not be loaded.")}
        </p>
      </CustomerShoppingShell>
    );
  }

  const organisation = org.data ?? null;
  if (!organisation) {
    return (
      <CustomerShoppingShell>
        <h1 className="text-2xl font-bold">Offer opportunities to talent</h1>
        <p className="mt-1 max-w-2xl text-muted-foreground">
          Sponsors, brands, festivals, schools and non-profits can post sponsorships, grants,
          competitions and brand deals. Our team checks each organisation before its opportunities
          show. Applying is always free, and you agree and pay anything you offer directly.
        </p>
        <div className="mt-6">
          <OrganisationForm organisation={null} onDone={refresh} />
        </div>
      </CustomerShoppingShell>
    );
  }

  const list = opps.data ?? [];

  return (
    <CustomerShoppingShell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">{organisation.name}</h1>
            {organisation.verified ? (
              <Badge>Checked</Badge>
            ) : (
              <Badge variant="secondary">Waiting for our check</Badge>
            )}
            {!organisation.is_published ? <Badge variant="secondary">Page hidden</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {ORGANISATION_KIND_LABEL[organisation.kind]}
            {organisation.is_published ? (
              <>
                {" · "}
                <Link to="/org/$slug" params={{ slug: organisation.slug }} className="underline">
                  View your page
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!editingOrg ? (
            <Button variant="outline" onClick={() => setEditingOrg(true)}>
              Edit organisation
            </Button>
          ) : null}
          {editing === null ? (
            <Button onClick={() => setEditing("new")}>Post an opportunity</Button>
          ) : null}
        </div>
      </div>

      {!organisation.verified ? (
        <p className="mt-4 rounded-lg border border-border p-3 text-sm">
          Our team checks every organisation before its opportunities show to talent. You can post
          now, and they go live once the check is done. A website and contact email help us check
          faster.
          {!organisation.is_published ? " Your page also needs to be public." : ""}
        </p>
      ) : null}

      {editingOrg ? (
        <div className="mt-6">
          <OrganisationForm
            organisation={organisation}
            onDone={() => {
              setEditingOrg(false);
              refresh();
            }}
            onCancel={() => setEditingOrg(false)}
          />
        </div>
      ) : null}

      {editing !== null ? (
        <div className="mt-6">
          <OpportunityForm
            key={editing === "new" ? "new" : editing.id}
            opportunity={editing === "new" ? null : editing}
            onDone={() => {
              setEditing(null);
              refresh();
            }}
          />
        </div>
      ) : null}

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Your opportunities</h2>
        {opps.isLoading ? <Skeleton className="mt-3 h-40" /> : null}
        {opps.error ? (
          <p className="mt-3 text-sm text-destructive">
            {readableError(opps.error as Error, "Your opportunities could not be loaded.")}
          </p>
        ) : null}
        {opps.data && list.length === 0 && editing === null ? (
          <div className="mt-3 rounded-xl border border-dashed border-border p-6">
            <p className="font-medium">You have not posted an opportunity yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Describe what you offer and who can apply, and talent can send applications.
            </p>
          </div>
        ) : null}
        <ul className="mt-3 space-y-4">
          {list.map((opportunity) => (
            <OpportunityCard
              key={opportunity.id}
              opportunity={opportunity}
              verified={organisation.verified && organisation.is_published}
              onEdit={() => setEditing(opportunity)}
              refresh={refresh}
            />
          ))}
        </ul>
      </section>
    </CustomerShoppingShell>
  );
}
