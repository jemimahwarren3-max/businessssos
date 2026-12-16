import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { ReportButton } from "@/components/talent/talent-requests";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/hooks/use-workspace";
import { friendlyDateTime, readableError } from "@/lib/format";
import { SUBJECT_KIND_LABEL, type Conversation } from "@/lib/talent/talent.contract";
import {
  getConversationFn,
  sendConversationMessageFn,
  setConversationBlockedFn,
} from "@/lib/talent/talent.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/conversation/$id")({
  head: () => ({ meta: [{ title: "Messages | Kwetuu" }] }),
  component: ConversationPage,
});

function ConversationPage() {
  const { id } = Route.useParams();
  const fetchConversation = useServerFn(getConversationFn);
  const conversation = useQuery({
    queryKey: ["conversation", id],
    queryFn: () => fetchConversation({ data: { id } }),
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  if (conversation.isLoading) {
    return (
      <CustomerShoppingShell>
        <Skeleton className="h-80" />
      </CustomerShoppingShell>
    );
  }
  if (conversation.isError || !conversation.data) {
    return (
      <CustomerShoppingShell>
        <h1 className="text-xl font-bold">This conversation is not available</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {readableError(
            (conversation.error as Error) ?? new Error(""),
            "It may have been removed, or it belongs to another account.",
          )}
        </p>
        <Button asChild className="mt-4" variant="outline">
          <Link to="/requests">My requests</Link>
        </Button>
      </CustomerShoppingShell>
    );
  }
  if (conversation.data.my_side === "business") {
    return <BusinessFrame conversation={conversation.data} />;
  }
  return (
    <CustomerShoppingShell>
      <Link to="/requests" className="text-sm text-muted-foreground underline">
        My requests
      </Link>
      <h1 className="mt-2 text-xl font-bold">
        {conversation.data.talent_slug ? (
          <Link
            to="/talent/$slug"
            params={{ slug: conversation.data.talent_slug }}
            className="underline"
          >
            {conversation.data.talent_name}
          </Link>
        ) : (
          conversation.data.talent_name
        )}
      </h1>
      <ConversationView conversation={conversation.data} />
    </CustomerShoppingShell>
  );
}

function BusinessFrame({ conversation }: { conversation: Conversation }) {
  const workspace = useWorkspace();
  if (!workspace.data) {
    return (
      <AppShell businessName="" role="" plan="" title="Messages">
        <Skeleton className="h-80" />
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
      title={conversation.customer_name}
      subtitle={conversation.subject_label}
      actions={
        <Button asChild variant="outline" size="sm">
          <Link to="/messages">All messages</Link>
        </Button>
      }
    >
      <ConversationView conversation={conversation} />
    </AppShell>
  );
}

function ConversationView({ conversation }: { conversation: Conversation }) {
  const queryClient = useQueryClient();
  const send = useServerFn(sendConversationMessageFn);
  const setBlocked = useServerFn(setConversationBlockedFn);
  const [body, setBody] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);
  const closed = conversation.blocked_by_me || conversation.blocked_by_them;
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["conversation", conversation.id] });

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [conversation.messages.length]);

  const sendMutation = useMutation({
    mutationFn: () => send({ data: { conversationId: conversation.id, body } }),
    onSuccess: () => {
      setBody("");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "Your message was not sent.")),
  });
  const blockMutation = useMutation({
    mutationFn: (blocked: boolean) =>
      setBlocked({ data: { conversationId: conversation.id, blocked } }),
    onSuccess: (_data, blocked) => {
      toast.success(blocked ? "Conversation closed." : "Conversation opened again.");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "That did not work.")),
  });

  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-muted-foreground">
        {SUBJECT_KIND_LABEL[conversation.subject_kind]}: {conversation.subject_label}
      </p>
      <div className="max-h-[60vh] space-y-2 overflow-y-auto rounded-xl border border-border p-3">
        {conversation.messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          conversation.messages.map((message) => {
            if (message.side === "system") {
              return (
                <p key={message.id} className="py-1 text-center text-xs text-muted-foreground">
                  {message.body} · {friendlyDateTime(message.created_at)}
                </p>
              );
            }
            const mine = message.side === conversation.my_side;
            return (
              <div key={message.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                    mine ? "bg-primary text-primary-foreground" : "bg-muted",
                  )}
                >
                  <p className="whitespace-pre-line break-words">{message.body}</p>
                  <p
                    className={cn(
                      "mt-1 text-[11px]",
                      mine ? "text-primary-foreground/80" : "text-muted-foreground",
                    )}
                  >
                    {friendlyDateTime(message.created_at)}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>
      {closed ? (
        <p className="text-sm text-muted-foreground">
          {conversation.blocked_by_me
            ? "You closed this conversation. No one can send messages here."
            : "This conversation was closed by the other person."}
        </p>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (body.trim()) sendMutation.mutate();
          }}
        >
          <Textarea
            value={body}
            maxLength={2000}
            rows={3}
            placeholder="Write a message"
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={!body.trim() || sendMutation.isPending}>
              {sendMutation.isPending ? "Sending…" : "Send"}
            </Button>
          </div>
        </form>
      )}
      <p className="text-xs text-muted-foreground">
        Agree on price and payment directly. Kwetuu does not take payments for bookings, and our
        team will never ask you for a code or password here.
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="text-xs text-muted-foreground underline"
          disabled={blockMutation.isPending}
          onClick={() => {
            const next = !conversation.blocked_by_me;
            if (
              !next ||
              window.confirm("Close this conversation? Neither of you can send messages after.")
            ) {
              blockMutation.mutate(next);
            }
          }}
        >
          {conversation.blocked_by_me ? "Open this conversation again" : "Block and close"}
        </button>
        <ReportButton
          targetKind="conversation"
          targetId={conversation.id}
          label="Report this conversation"
        />
      </div>
    </div>
  );
}
