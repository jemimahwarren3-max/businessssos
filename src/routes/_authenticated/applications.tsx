import { useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPermission, useWorkspace } from "@/hooks/use-workspace";
import { friendlyDate, readableError } from "@/lib/format";
import {
  APPLICATION_STATUS_LABEL,
  OPPORTUNITY_STATUS_LABEL,
  opportunitiesSearch,
  type MyApplications,
} from "@/lib/talent/opportunities.contract";
import { getMyApplicationsFn, withdrawApplicationFn } from "@/lib/talent/opportunities.functions";

export const Route = createFileRoute("/_authenticated/applications")({
  head: () => ({ meta: [{ title: "Applications | Kwetuu" }] }),
  component: ApplicationsPage,
});

function ApplicationRow({
  application,
  refresh,
}: {
  application: MyApplications["applications"][number];
  refresh: () => void;
}) {
  const withdraw = useServerFn(withdrawApplicationFn);
  const mutation = useMutation({
    mutationFn: () => withdraw({ data: { applicationId: application.id } }),
    onSuccess: () => {
      toast.success("Application withdrawn.");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "That did not work.")),
  });
  const canWithdraw = application.status === "submitted" || application.status === "shortlisted";

  return (
    <li className="rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            to="/opportunities/$id"
            params={{ id: application.opportunity_id }}
            className="font-medium underline"
          >
            {application.opportunity_title}
          </Link>
          <p className="text-sm text-muted-foreground">
            {application.organisation_name} · Sent {friendlyDate(application.created_at)}
          </p>
          <p className="text-sm">
            {APPLICATION_STATUS_LABEL[application.status]}
            {` · Opportunity: ${OPPORTUNITY_STATUS_LABEL[application.opportunity_status]}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {application.conversation_id ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/conversation/$id" params={{ id: application.conversation_id }}>
                Messages
              </Link>
            </Button>
          ) : null}
          {canWithdraw ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={mutation.isPending}
              onClick={() => {
                if (window.confirm("Withdraw this application?")) mutation.mutate();
              }}
            >
              Withdraw
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function ApplicationsPage() {
  const navigate = useNavigate();
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const businessId = workspace.data?.business.id ?? null;
  const canSend = hasPermission(workspace.data, "business.settings");
  const fetchList = useServerFn(getMyApplicationsFn);
  const list = useQuery({
    queryKey: ["my-applications", businessId],
    queryFn: () => fetchList({ data: { businessId: businessId! } }),
    enabled: Boolean(businessId),
  });

  useEffect(() => {
    if (!workspace.isLoading && workspace.data === null) {
      navigate({ to: "/onboarding", replace: true });
    }
  }, [workspace.isLoading, workspace.data, navigate]);

  if (!workspace.data) {
    return (
      <AppShell businessName="" role="" plan="" title="Applications">
        <Skeleton className="h-64" />
      </AppShell>
    );
  }

  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["my-applications", businessId] });
  const applications = list.data?.applications ?? [];
  const invites = list.data?.invites ?? [];

  return (
    <AppShell
      businessName={workspace.data.business.name}
      role={workspace.data.role}
      plan={workspace.data.plan}
      title="Applications"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {canSend
            ? "Sponsorships, grants and other opportunities you applied for. Applying is always free; never pay anyone to apply."
            : "Applications sent from this profile. Only the owner or a manager can send new ones."}
        </p>
        <Button asChild>
          <Link to="/opportunities" search={opportunitiesSearch()}>
            Find opportunities
          </Link>
        </Button>
      </div>
      {list.isLoading ? <Skeleton className="mt-6 h-40" /> : null}
      {list.error ? (
        <p className="mt-6 text-sm text-destructive">
          {readableError(list.error as Error, "Applications could not be loaded.")}
        </p>
      ) : null}

      {invites.length > 0 ? (
        <section className="mt-6">
          <h2 className="font-semibold">Invited to apply</h2>
          <ul className="mt-2 space-y-2">
            {invites.map((invite) => (
              <li key={invite.opportunity_id} className="rounded-xl border border-border p-4">
                <Link
                  to="/opportunities/$id"
                  params={{ id: invite.opportunity_id }}
                  className="font-medium underline"
                >
                  {invite.opportunity_title}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {invite.organisation_name} · {friendlyDate(invite.created_at)}
                  {invite.accepting ? "" : " · No longer taking applications"}
                </p>
                {invite.note ? (
                  <p className="mt-1 text-sm">
                    <span className="text-muted-foreground">Their note: </span>
                    {invite.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6">
        {invites.length > 0 ? <h2 className="font-semibold">Your applications</h2> : null}
        {list.data && applications.length === 0 ? (
          <div className="mt-2 rounded-xl border border-dashed border-border p-6">
            <p className="font-medium">No applications yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Opportunities come from organisations our team has checked, newest first.
            </p>
          </div>
        ) : null}
        <ul className="mt-2 space-y-3">
          {applications.map((application) => (
            <ApplicationRow key={application.id} application={application} refresh={refresh} />
          ))}
        </ul>
      </section>
    </AppShell>
  );
}
