import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { ConversationList } from "@/components/talent/conversation-list";
import { MyCustomOrdersSection, MyShopOrdersSection } from "@/components/talent/my-orders";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { friendlyDateTime, readableError } from "@/lib/format";
import {
  BOOKING_STATUS_LABEL,
  discoverSearch,
  type MyRequests,
} from "@/lib/talent/talent.contract";
import {
  cancelMyTalentBookingFn,
  getMyTalentRequestsFn,
  listMyConversationsFn,
  submitTalentReviewFn,
} from "@/lib/talent/talent.functions";

export const Route = createFileRoute("/_authenticated/requests")({
  head: () => ({ meta: [{ title: "My requests | Kwetuu" }] }),
  component: RequestsPage,
});

const QUOTE_STATUS_LABEL: Record<string, string> = {
  pending: "Waiting for reply",
  quoted: "Quote received",
  accepted: "Accepted",
  converted: "Booked",
  declined: "Declined",
};

type Booking = MyRequests["bookings"][number];

function ReviewForm({ booking, onDone }: { booking: Booking; onDone: () => void }) {
  const submit = useServerFn(submitTalentReviewFn);
  const [rating, setRating] = useState(booking.review?.rating ?? 0);
  const [body, setBody] = useState(booking.review?.body ?? "");
  const mutation = useMutation({
    mutationFn: () => submit({ data: { bookingId: booking.id, rating, body } }),
    onSuccess: () => {
      toast.success("Thank you for your review.");
      onDone();
    },
    onError: (error) => toast.error(readableError(error as Error, "Your review was not saved.")),
  });
  return (
    <div className="mt-3 space-y-2 rounded-lg bg-muted/40 p-3">
      <Label>Your rating</Label>
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={rating === value}
            aria-label={`${value} out of 5`}
            className={value <= rating ? "text-xl" : "text-xl text-muted-foreground/40"}
            onClick={() => setRating(value)}
          >
            ★
          </button>
        ))}
      </div>
      <Textarea
        value={body}
        maxLength={1500}
        placeholder="How did it go?"
        onChange={(e) => setBody(e.target.value)}
      />
      <Button
        size="sm"
        disabled={rating < 1 || body.trim().length < 10 || mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {booking.review ? "Update review" : "Post review"}
      </Button>
    </div>
  );
}

function BookingRow({ booking, refresh }: { booking: Booking; refresh: () => void }) {
  const cancel = useServerFn(cancelMyTalentBookingFn);
  const [reviewing, setReviewing] = useState(false);
  const cancelMutation = useMutation({
    mutationFn: () => cancel({ data: { bookingId: booking.id } }),
    onSuccess: () => {
      toast.success("Booking cancelled.");
      refresh();
    },
    onError: (error) =>
      toast.error(readableError(error as Error, "The booking was not cancelled.")),
  });
  const canCancel =
    (booking.status === "pending" || booking.status === "confirmed") &&
    new Date(booking.starts_at).getTime() > Date.now();

  return (
    <li className="rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">
            {booking.service_name} with{" "}
            {booking.talent_slug ? (
              <Link to="/talent/$slug" params={{ slug: booking.talent_slug }} className="underline">
                {booking.talent_name}
              </Link>
            ) : (
              booking.talent_name
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            {friendlyDateTime(booking.starts_at)} ·{" "}
            {BOOKING_STATUS_LABEL[booking.status] ?? booking.status}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {booking.conversation_id ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/conversation/$id" params={{ id: booking.conversation_id }}>
                Messages
              </Link>
            </Button>
          ) : null}
          {canCancel ? (
            <Button
              size="sm"
              variant="outline"
              disabled={cancelMutation.isPending}
              onClick={() => {
                if (window.confirm("Cancel this booking?")) cancelMutation.mutate();
              }}
            >
              Cancel
            </Button>
          ) : null}
          {booking.status === "completed" ? (
            <Button size="sm" variant="outline" onClick={() => setReviewing((v) => !v)}>
              {booking.review ? "Edit review" : "Leave a review"}
            </Button>
          ) : null}
        </div>
      </div>
      {reviewing ? (
        <ReviewForm
          booking={booking}
          onDone={() => {
            setReviewing(false);
            refresh();
          }}
        />
      ) : null}
    </li>
  );
}

function RequestsPage() {
  const fetchRequests = useServerFn(getMyTalentRequestsFn);
  const queryClient = useQueryClient();
  const fetchConversations = useServerFn(listMyConversationsFn);
  const requests = useQuery({ queryKey: ["my-talent-requests"], queryFn: () => fetchRequests() });
  const conversations = useQuery({
    queryKey: ["my-conversations"],
    queryFn: () => fetchConversations({ data: { businessId: null } }),
    refetchInterval: 30_000,
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["my-talent-requests"] });

  return (
    <CustomerShoppingShell>
      <h1 className="text-2xl font-bold">My requests</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Bookings, quotes, custom orders and shop orders you made on Kwetuu.
      </p>
      {requests.isLoading ? (
        <Skeleton className="mt-6 h-48" />
      ) : requests.isError ? (
        <p className="mt-6 text-sm text-destructive">
          {readableError(requests.error as Error, "Your requests could not be loaded.")}
        </p>
      ) : (
        <div className="mt-6 space-y-8">
          <section>
            <h2 className="text-lg font-semibold">Messages</h2>
            {conversations.isError ? (
              <p className="mt-2 text-sm text-destructive">Messages could not be loaded.</p>
            ) : (
              <ConversationList
                items={conversations.data ?? []}
                empty="No messages yet. Replies to your requests show here."
              />
            )}
          </section>
          <section>
            <h2 className="text-lg font-semibold">Bookings</h2>
            {requests.data!.bookings.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No bookings yet.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {requests.data!.bookings.map((booking) => (
                  <BookingRow key={booking.id} booking={booking} refresh={refresh} />
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="text-lg font-semibold">Quote requests</h2>
            {requests.data!.quotes.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No quote requests yet.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {requests.data!.quotes.map((quote) => (
                  <li key={quote.id} className="rounded-xl border border-border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {quote.service_name ?? "Quote"} from{" "}
                          {quote.talent_slug ? (
                            <Link
                              to="/talent/$slug"
                              params={{ slug: quote.talent_slug }}
                              className="underline"
                            >
                              {quote.talent_name}
                            </Link>
                          ) : (
                            quote.talent_name
                          )}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Sent {friendlyDateTime(quote.created_at)} ·{" "}
                          {QUOTE_STATUS_LABEL[quote.status] ?? quote.status}
                        </p>
                        {quote.description ? (
                          <p className="mt-1 line-clamp-2 text-sm">{quote.description}</p>
                        ) : null}
                      </div>
                      {quote.conversation_id ? (
                        <Button asChild size="sm" variant="outline">
                          <Link to="/conversation/$id" params={{ id: quote.conversation_id }}>
                            Messages
                          </Link>
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <MyCustomOrdersSection />
          <MyShopOrdersSection />
          <Button asChild variant="outline">
            <Link to="/discover" search={discoverSearch()}>
              Find more talent
            </Link>
          </Button>
        </div>
      )}
    </CustomerShoppingShell>
  );
}
