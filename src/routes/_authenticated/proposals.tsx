import { useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPermission, useWorkspace } from "@/hooks/use-workspace";
import { formatMoney, friendlyDate, readableError } from "@/lib/format";
import {
  PROJECT_STATUS_LABEL,
  PROPOSAL_STATUS_LABEL,
  projectsSearch,
  type MyProposals,
} from "@/lib/talent/talent.contract";
import { getMyProposalsFn, withdrawProposalFn } from "@/lib/talent/projects.functions";

export const Route = createFileRoute("/_authenticated/proposals")({
  head: () => ({ meta: [{ title: "Projects to bid on | Kwetuu" }] }),
  component: ProposalsPage,
});

function ProposalRow({
  proposal,
  refresh,
}: {
  proposal: MyProposals[number];
  refresh: () => void;
}) {
  const withdraw = useServerFn(withdrawProposalFn);
  const mutation = useMutation({
    mutationFn: () => withdraw({ data: { proposalId: proposal.id } }),
    onSuccess: () => {
      toast.success("Proposal withdrawn.");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "That did not work.")),
  });
  const canWithdraw = proposal.status === "submitted" || proposal.status === "shortlisted";

  return (
    <li className="rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            to="/projects/$id"
            params={{ id: proposal.project_id }}
            className="font-medium underline"
          >
            {proposal.project_title}
          </Link>
          <p className="text-sm text-muted-foreground">
            {proposal.organisation_name || "Private client"} · Sent{" "}
            {friendlyDate(proposal.created_at)}
          </p>
          <p className="text-sm">
            {PROPOSAL_STATUS_LABEL[proposal.status]}
            {proposal.price !== null ? ` · ${formatMoney(proposal.price, proposal.currency)}` : ""}
            {proposal.timeline ? ` · ${proposal.timeline}` : ""}
            {` · Project: ${PROJECT_STATUS_LABEL[proposal.project_status]}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {proposal.conversation_id ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/conversation/$id" params={{ id: proposal.conversation_id }}>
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
                if (window.confirm("Withdraw this proposal?")) mutation.mutate();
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

function ProposalsPage() {
  const navigate = useNavigate();
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const businessId = workspace.data?.business.id ?? null;
  const canSend = hasPermission(workspace.data, "business.settings");
  const fetchList = useServerFn(getMyProposalsFn);
  const list = useQuery({
    queryKey: ["my-proposals", businessId],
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
      <AppShell businessName="" role="" plan="" title="Projects to bid on">
        <Skeleton className="h-64" />
      </AppShell>
    );
  }

  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["my-proposals", businessId] });
  const proposals = list.data ?? [];

  return (
    <AppShell
      businessName={workspace.data.business.name}
      role={workspace.data.role}
      plan={workspace.data.plan}
      title="Projects to bid on"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {canSend
            ? "Proposals you sent from your talent profile. Agree the price and payment directly with the client."
            : "Proposals sent from this profile. Only the owner or a manager can send new ones."}
        </p>
        <Button asChild>
          <Link to="/projects" search={projectsSearch()}>
            Find open projects
          </Link>
        </Button>
      </div>
      <div className="mt-6">
        {list.isLoading ? <Skeleton className="h-40" /> : null}
        {list.error ? (
          <p className="text-sm text-destructive">
            {readableError(list.error as Error, "Proposals could not be loaded.")}
          </p>
        ) : null}
        {list.data && proposals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6">
            <p className="font-medium">No proposals yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Open projects are listed newest first. Send a proposal with your price and timeline.
            </p>
          </div>
        ) : null}
        <ul className="space-y-3">
          {proposals.map((proposal) => (
            <ProposalRow key={proposal.id} proposal={proposal} refresh={refresh} />
          ))}
        </ul>
      </div>
    </AppShell>
  );
}
