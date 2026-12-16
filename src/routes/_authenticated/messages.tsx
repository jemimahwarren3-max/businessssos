import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/app-shell";
import { ConversationList } from "@/components/talent/conversation-list";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/hooks/use-workspace";
import { readableError } from "@/lib/format";
import { listMyConversationsFn } from "@/lib/talent/talent.functions";

export const Route = createFileRoute("/_authenticated/messages")({
  head: () => ({ meta: [{ title: "Messages | Kwetuu" }] }),
  component: MessagesPage,
});

function MessagesPage() {
  const navigate = useNavigate();
  const workspace = useWorkspace();
  const businessId = workspace.data?.business.id ?? null;
  const fetchList = useServerFn(listMyConversationsFn);
  const list = useQuery({
    queryKey: ["business-conversations", businessId],
    queryFn: () => fetchList({ data: { businessId } }),
    enabled: Boolean(businessId),
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (!workspace.isLoading && workspace.data === null) {
      navigate({ to: "/onboarding", replace: true });
    }
  }, [workspace.isLoading, workspace.data, navigate]);

  if (!workspace.data) {
    return (
      <AppShell businessName="" role="" plan="" title="Messages">
        <Skeleton className="h-64" />
      </AppShell>
    );
  }

  return (
    <AppShell
      businessName={workspace.data.business.name}
      role={workspace.data.role}
      plan={workspace.data.plan}
      isReadOnly={workspace.data.isReadOnly}
      billingEnabled={workspace.data.billingEnabled}
      title="Messages"
      subtitle="Booking requests and quote requests from people who found your profile."
    >
      {list.isLoading ? (
        <Skeleton className="h-64" />
      ) : list.isError ? (
        <p className="text-sm text-destructive">
          {readableError(list.error as Error, "Messages could not be loaded.")}
        </p>
      ) : (
        <ConversationList
          items={list.data ?? []}
          empty="No messages yet. When someone books you or asks for a quote, it shows here."
        />
      )}
    </AppShell>
  );
}
