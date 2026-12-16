import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatMoney, friendlyDateTime, readableError } from "@/lib/format";
import { fulfilmentStatusLabel, paymentStatusLabel } from "@/lib/storefront/order-desk";
import {
  CUSTOM_ORDER_STATUS_LABEL,
  FULFILMENT_CHOICE_LABEL,
  type MyCustomOrders,
} from "@/lib/talent/talent.contract";
import {
  getMyCustomOrdersFn,
  getMyShopOrdersFn,
  respondMyCustomOrderFn,
} from "@/lib/talent/talent-commerce.functions";

type CustomOrder = MyCustomOrders[number];

function CustomOrderRow({ order, refresh }: { order: CustomOrder; refresh: () => void }) {
  const respond = useServerFn(respondMyCustomOrderFn);
  const mutation = useMutation({
    mutationFn: (action: "accept" | "cancel") => respond({ data: { orderId: order.id, action } }),
    onSuccess: (_data, action) => {
      toast.success(action === "accept" ? "Price accepted." : "Request cancelled.");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "That did not work.")),
  });
  const price =
    order.quoted_price !== null && order.currency
      ? formatMoney(order.quoted_price, order.currency)
      : null;

  return (
    <li className="rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {order.product_name ? `Custom ${order.product_name}` : "Custom order"} from{" "}
            {order.talent_slug ? (
              <Link to="/talent/$slug" params={{ slug: order.talent_slug }} className="underline">
                {order.talent_name}
              </Link>
            ) : (
              order.talent_name
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            Sent {friendlyDateTime(order.created_at)} · {CUSTOM_ORDER_STATUS_LABEL[order.status]}
            {" · "}
            {FULFILMENT_CHOICE_LABEL[order.fulfilment]}
          </p>
          {price ? (
            <p className="mt-1 text-sm">
              Price: <span className="font-medium">{price}</span>
              {order.payment_status === "paid" ? " · Payment recorded by the talent" : ""}
            </p>
          ) : null}
          {order.quote_note ? <p className="mt-1 text-sm">{order.quote_note}</p> : null}
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{order.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {order.status === "quoted" ? (
            <Button
              size="sm"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("accept")}
            >
              Accept price
            </Button>
          ) : null}
          {order.status === "requested" || order.status === "quoted" ? (
            <Button
              size="sm"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("cancel")}
            >
              Cancel request
            </Button>
          ) : null}
          {order.conversation_id ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/conversation/$id" params={{ id: order.conversation_id }}>
                Messages
              </Link>
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function MyCustomOrdersSection() {
  const fetchOrders = useServerFn(getMyCustomOrdersFn);
  const queryClient = useQueryClient();
  const orders = useQuery({ queryKey: ["my-custom-orders"], queryFn: () => fetchOrders() });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["my-custom-orders"] });

  return (
    <section>
      <h2 className="text-lg font-semibold">Custom orders</h2>
      {orders.isLoading ? null : orders.isError ? (
        <p className="mt-2 text-sm text-destructive">Custom orders could not be loaded.</p>
      ) : orders.data!.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No custom orders yet.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {orders.data!.map((order) => (
            <CustomOrderRow key={order.id} order={order} refresh={refresh} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function MyShopOrdersSection() {
  const fetchOrders = useServerFn(getMyShopOrdersFn);
  const orders = useQuery({ queryKey: ["my-shop-orders"], queryFn: () => fetchOrders() });

  return (
    <section>
      <h2 className="text-lg font-semibold">Shop orders</h2>
      {orders.isLoading ? null : orders.isError ? (
        <p className="mt-2 text-sm text-destructive">Shop orders could not be loaded.</p>
      ) : orders.data!.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No shop orders linked to your account yet. Orders placed while signed in show here.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {orders.data!.map((order) => (
            <li
              key={`${order.store_slug}-${order.reference}`}
              className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border p-4"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {order.store_name} · {order.reference}
                </p>
                <p className="text-sm text-muted-foreground">
                  {friendlyDateTime(order.created_at)} ·{" "}
                  {fulfilmentStatusLabel(order.fulfilment_status)} ·{" "}
                  {paymentStatusLabel(order.payment_status)}
                </p>
                <p className="text-sm">{formatMoney(order.total, order.currency)}</p>
              </div>
              <Button asChild size="sm" variant="outline">
                <a href={`/store/${order.store_slug}/order/${order.reference}`}>Track order</a>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
