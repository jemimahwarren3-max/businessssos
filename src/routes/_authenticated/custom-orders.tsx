import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { hasPermission, useWorkspace } from "@/hooks/use-workspace";
import { formatMoney, friendlyDateTime, readableError } from "@/lib/format";
import {
  CUSTOM_ORDER_STATUS_LABEL,
  FULFILMENT_CHOICE_LABEL,
  type SellerCustomOrders,
} from "@/lib/talent/talent.contract";
import {
  listSellerCustomOrdersFn,
  quoteCustomOrderFn,
  recordCustomOrderPaymentFn,
  setCustomOrderStatusFn,
} from "@/lib/talent/talent-commerce.functions";

export const Route = createFileRoute("/_authenticated/custom-orders")({
  head: () => ({ meta: [{ title: "Custom orders | Kwetuu" }] }),
  component: CustomOrdersPage,
});

type Order = SellerCustomOrders[number];
type Step = "declined" | "in_progress" | "ready" | "completed" | "cancelled";

const OPEN = new Set(["requested", "quoted", "accepted", "in_progress", "ready"]);

function nextSteps(order: Order): { step: Step; label: string }[] {
  switch (order.status) {
    case "requested":
    case "quoted":
      return [{ step: "declined", label: "Decline" }];
    case "accepted":
      return [
        { step: "in_progress", label: "Start making" },
        { step: "ready", label: "Mark ready" },
        { step: "cancelled", label: "Cancel order" },
      ];
    case "in_progress":
      return [
        { step: "ready", label: "Mark ready" },
        { step: "completed", label: "Mark completed" },
        { step: "cancelled", label: "Cancel order" },
      ];
    case "ready":
      return [
        { step: "completed", label: "Mark completed" },
        { step: "cancelled", label: "Cancel order" },
      ];
    default:
      return [];
  }
}

function OrderCard({
  order,
  businessId,
  currency,
  canRecordPayment,
  refresh,
}: {
  order: Order;
  businessId: string;
  currency: string;
  canRecordPayment: boolean;
  refresh: () => void;
}) {
  const quote = useServerFn(quoteCustomOrderFn);
  const setStatus = useServerFn(setCustomOrderStatusFn);
  const recordPayment = useServerFn(recordCustomOrderPaymentFn);
  const [price, setPrice] = useState(order.quoted_price ? String(order.quoted_price) : "");
  const [note, setNote] = useState(order.quote_note ?? "");
  const [paymentNote, setPaymentNote] = useState("");

  const onError = (error: unknown) =>
    toast.error(readableError(error as Error, "That did not work. Please try again."));
  const quoteMutation = useMutation({
    mutationFn: () =>
      quote({ data: { businessId, orderId: order.id, price: Number(price), note } }),
    onSuccess: () => {
      toast.success("Price sent.");
      refresh();
    },
    onError,
  });
  const statusMutation = useMutation({
    mutationFn: (status: Step) => setStatus({ data: { businessId, orderId: order.id, status } }),
    onSuccess: () => {
      toast.success("Order updated.");
      refresh();
    },
    onError,
  });
  const paymentMutation = useMutation({
    mutationFn: () => recordPayment({ data: { businessId, orderId: order.id, note: paymentNote } }),
    onSuccess: () => {
      toast.success("Payment recorded.");
      refresh();
    },
    onError,
  });
  const busy = quoteMutation.isPending || statusMutation.isPending || paymentMutation.isPending;
  const canQuote = order.status === "requested" || order.status === "quoted";
  const canPay =
    canRecordPayment &&
    order.payment_status === "unpaid" &&
    ["accepted", "in_progress", "ready"].includes(order.status);

  return (
    <li className="rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {order.product_name ? `Custom ${order.product_name}` : "Custom order"} for{" "}
            {order.customer_name}
          </p>
          <p className="text-sm text-muted-foreground">
            {friendlyDateTime(order.created_at)} · {CUSTOM_ORDER_STATUS_LABEL[order.status]} ·{" "}
            {FULFILMENT_CHOICE_LABEL[order.fulfilment]}
            {order.needed_by ? ` · Needed by ${order.needed_by}` : ""}
          </p>
          <p className="text-sm text-muted-foreground">Phone: {order.customer_phone}</p>
          <p className="mt-2 whitespace-pre-line text-sm">{order.description}</p>
          {order.quoted_price !== null && order.currency ? (
            <p className="mt-2 text-sm">
              Price:{" "}
              <span className="font-medium">{formatMoney(order.quoted_price, order.currency)}</span>
              {order.payment_status === "paid"
                ? ` · Payment recorded${order.payment_recorded_at ? ` ${friendlyDateTime(order.payment_recorded_at)}` : ""}`
                : " · Not paid yet"}
            </p>
          ) : null}
        </div>
        {order.conversation_id ? (
          <Button asChild size="sm" variant="outline">
            <Link to="/conversation/$id" params={{ id: order.conversation_id }}>
              Messages
            </Link>
          </Button>
        ) : null}
      </div>

      {canQuote ? (
        <div className="mt-3 grid gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor={`price-${order.id}`}>Price ({currency})</Label>
            <Input
              id={`price-${order.id}`}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`note-${order.id}`}>Note for the customer (optional)</Label>
            <Textarea
              id={`note-${order.id}`}
              rows={1}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <Button disabled={busy || !(Number(price) > 0)} onClick={() => quoteMutation.mutate()}>
            {order.status === "quoted" ? "Update price" : "Send price"}
          </Button>
        </div>
      ) : null}

      {canPay ? (
        <div className="mt-3 grid gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor={`pay-${order.id}`}>Payment note (optional)</Label>
            <Input
              id={`pay-${order.id}`}
              maxLength={300}
              placeholder="For example cash, or a transfer reference"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
            />
          </div>
          <Button variant="outline" disabled={busy} onClick={() => paymentMutation.mutate()}>
            I received the payment
          </Button>
        </div>
      ) : null}

      {nextSteps(order).length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {nextSteps(order).map(({ step, label }) => (
            <Button
              key={step}
              size="sm"
              variant={step === "declined" || step === "cancelled" ? "ghost" : "secondary"}
              disabled={busy || (step === "completed" && order.payment_status !== "paid")}
              title={
                step === "completed" && order.payment_status !== "paid"
                  ? "Record the payment first"
                  : undefined
              }
              onClick={() => statusMutation.mutate(step)}
            >
              {label}
            </Button>
          ))}
        </div>
      ) : null}
    </li>
  );
}

function CustomOrdersPage() {
  const navigate = useNavigate();
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const businessId = workspace.data?.business.id ?? null;
  const fetchList = useServerFn(listSellerCustomOrdersFn);
  const canManage = hasPermission(workspace.data, "orders.manage");
  const list = useQuery({
    queryKey: ["seller-custom-orders", businessId],
    queryFn: () => fetchList({ data: { businessId: businessId! } }),
    enabled: Boolean(businessId) && canManage,
  });
  const [showClosed, setShowClosed] = useState(false);

  useEffect(() => {
    if (!workspace.isLoading && workspace.data === null) {
      navigate({ to: "/onboarding", replace: true });
    }
  }, [workspace.isLoading, workspace.data, navigate]);

  if (!workspace.data) {
    return (
      <AppShell businessName="" role="" plan="" title="Custom orders">
        <Skeleton className="h-64" />
      </AppShell>
    );
  }

  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["seller-custom-orders", businessId] });
  const orders = list.data ?? [];
  const shown = orders.filter((order) => showClosed || OPEN.has(order.status));

  return (
    <AppShell
      businessName={workspace.data.business.name}
      role={workspace.data.role}
      plan={workspace.data.plan}
      isReadOnly={workspace.data.isReadOnly}
      billingEnabled={workspace.data.billingEnabled}
      title="Custom orders"
      subtitle="Requests to make something for a customer. Send a price, then record payment when you receive it."
    >
      {!canManage ? (
        <p className="text-sm text-muted-foreground">
          Ask the business owner for access to online orders to see custom orders.
        </p>
      ) : list.isLoading ? (
        <Skeleton className="h-64" />
      ) : list.isError ? (
        <p className="text-sm text-destructive">
          {readableError(list.error as Error, "Custom orders could not be loaded.")}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {shown.length} {showClosed ? "orders" : "open orders"}
            </p>
            <Button size="sm" variant="ghost" onClick={() => setShowClosed((v) => !v)}>
              {showClosed ? "Show open only" : "Show finished too"}
            </Button>
          </div>
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No custom orders yet. Customers can ask for one from the Products section of your
              talent profile once your online store is published.
            </p>
          ) : (
            <ul className="space-y-3">
              {shown.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  businessId={workspace.data!.business.id}
                  currency={workspace.data!.business.currency ?? "USD"}
                  canRecordPayment={hasPermission(workspace.data, "payments.record")}
                  refresh={refresh}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </AppShell>
  );
}
