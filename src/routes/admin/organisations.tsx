import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/admin-shell";
import { NoteAction } from "@/components/admin/note-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { friendlyDate, readableError } from "@/lib/format";
import { ORGANISATION_KIND_LABEL } from "@/lib/talent/opportunities.contract";
import {
  getAdminOrganisationsFn,
  setOrganisationVerifiedFn,
} from "@/lib/talent/talent-admin.functions";

export const Route = createFileRoute("/admin/organisations")({
  component: AdminOrganisationsPage,
});

// Opportunities only show publicly once the team has checked the organisation
// behind them: that it is real and that the person posting can act for it.
function AdminOrganisationsPage() {
  const queryClient = useQueryClient();
  const fetchList = useServerFn(getAdminOrganisationsFn);
  const setVerified = useServerFn(setOrganisationVerifiedFn);
  const [onlyUnverified, setOnlyUnverified] = useState(true);

  const list = useQuery({
    queryKey: ["admin-organisations", onlyUnverified],
    queryFn: () => fetchList({ data: { onlyUnverified } }),
  });
  const verifyMutation = useMutation({
    mutationFn: (input: { organisationId: string; verified: boolean; note: string }) =>
      setVerified({ data: input }),
    onSuccess: (_result, input) => {
      toast.success(input.verified ? "Organisation checked." : "Check removed.");
      void queryClient.invalidateQueries({ queryKey: ["admin-organisations"] });
    },
    onError: (error) => toast.error(readableError(error as Error, "Organisation not updated.")),
  });

  return (
    <AdminShell title="Organisations">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={onlyUnverified ? "default" : "outline"}
          onClick={() => setOnlyUnverified(true)}
        >
          Waiting for a check
        </Button>
        <Button
          size="sm"
          variant={onlyUnverified ? "outline" : "default"}
          onClick={() => setOnlyUnverified(false)}
        >
          All
        </Button>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Check that the organisation is real and that the person posting can act for it, for example
        by its website, registration or a call to a number you found yourself. Their opportunities
        stay hidden until you mark it checked. Changing the organisation name removes the check.
      </p>
      {list.isLoading ? <Skeleton className="mt-4 h-40" /> : null}
      {list.error ? (
        <p className="mt-4 text-sm text-destructive">
          {readableError(list.error as Error, "Organisations could not be loaded.")}
        </p>
      ) : null}
      {list.data && list.data.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nothing waiting.</p>
      ) : null}
      <ul className="mt-4 space-y-3">
        {(list.data ?? []).map((org) => (
          <li key={org.id} className="rounded-xl border border-border p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{org.name}</span>
              <Badge variant="outline">{ORGANISATION_KIND_LABEL[org.kind]}</Badge>
              {org.verified ? (
                <Badge>Checked</Badge>
              ) : (
                <Badge variant="secondary">Not checked</Badge>
              )}
              {!org.is_published ? <Badge variant="secondary">Not published</Badge> : null}
              <span className="text-muted-foreground">Joined {friendlyDate(org.created_at)}</span>
              {org.is_published ? (
                <Link
                  to="/org/$slug"
                  params={{ slug: org.slug }}
                  className="underline"
                  target="_blank"
                >
                  View page
                </Link>
              ) : null}
            </div>
            <p className="mt-2 text-muted-foreground">
              {[org.city, org.country].filter(Boolean).join(", ")}
              {org.website ? ` · ${org.website}` : ""}
              {org.contact_email ? ` · ${org.contact_email}` : ""}
              {` · ${org.opportunity_count} ${org.opportunity_count === 1 ? "opportunity" : "opportunities"}`}
            </p>
            {org.about ? <p className="mt-2 whitespace-pre-line">{org.about}</p> : null}
            {org.verification_note ? (
              <p className="mt-2 text-muted-foreground">Note: {org.verification_note}</p>
            ) : null}
            <NoteAction
              pending={verifyMutation.isPending}
              actions={
                org.verified
                  ? [{ label: "Remove check", value: "unverify" }]
                  : [{ label: "Mark checked", value: "verify" }]
              }
              onSubmit={(value, note) =>
                verifyMutation.mutate({
                  organisationId: org.id,
                  verified: value === "verify",
                  note,
                })
              }
            />
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}
