import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSignedIn } from "@/hooks/use-signed-in";
import { friendlyDateTime, readableError } from "@/lib/format";
import {
  REPORT_REASONS,
  REPORT_REASON_LABEL,
  formatTalentPrice,
  type PublicReviews,
  type PublicService,
} from "@/lib/talent/talent.contract";
import {
  getPublicTalentSlotsFn,
  reportContentFn,
  requestTalentBookingFn,
  requestTalentQuotesFn,
} from "@/lib/talent/talent.functions";

function SignInLink({ slug, children }: { slug?: string; children: React.ReactNode }) {
  return (
    <Button asChild>
      <Link
        to="/auth"
        search={{ mode: "signin", redirect: slug ? `/talent/${slug}` : "/discover" }}
      >
        {children}
      </Link>
    </Button>
  );
}

function todayIso(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function AdultBox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <Checkbox checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <span>I am 18 or older.</span>
    </label>
  );
}

function ContactFields({
  name,
  phone,
  setName,
  setPhone,
}: {
  name: string;
  phone: string;
  setName: (v: string) => void;
  setPhone: (v: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="request-name">Your name</Label>
        <Input
          id="request-name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="request-phone">Phone or WhatsApp</Label>
        <Input
          id="request-phone"
          type="tel"
          value={phone}
          maxLength={30}
          onChange={(e) => setPhone(e.target.value)}
        />
      </div>
    </div>
  );
}

const MONEY_NOTE = `Payment is agreed directly between you and the person you book. Kwetuu does not take payments for bookings.`;

function BookDialog({
  slug,
  service,
  open,
  onOpenChange,
}: {
  slug: string;
  service: PublicService;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const fetchSlots = useServerFn(getPublicTalentSlotsFn);
  const book = useServerFn(requestTalentBookingFn);
  const [date, setDate] = useState(todayIso());
  const [slot, setSlot] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [adult, setAdult] = useState(false);

  const slots = useQuery({
    queryKey: ["talent-slots", slug, service.id, date],
    queryFn: () => fetchSlots({ data: { slug, serviceId: service.id, date } }),
    enabled: open && Boolean(date),
  });

  const mutation = useMutation({
    mutationFn: () =>
      book({
        data: {
          slug,
          serviceId: service.id,
          startsAt: slot ?? "",
          name,
          phone,
          notes,
          adultConfirmed: adult as true,
        },
      }),
    onSuccess: (result) => {
      toast.success(
        result.status === "confirmed"
          ? "Your booking is confirmed."
          : "Request sent. You will hear back in your messages.",
      );
      onOpenChange(false);
      if (result.conversation_id) {
        void navigate({ to: "/conversation/$id", params: { id: result.conversation_id } });
      } else {
        void navigate({ to: "/requests" });
      }
    },
    onError: (error) => toast.error(readableError(error as Error, "Your request was not sent.")),
  });

  const ready = slot && name.trim().length >= 2 && phone.trim() && adult;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Book {service.name}</DialogTitle>
          <DialogDescription>
            {formatTalentPrice(service.price, service.currency, service.pricing_type)}
            {service.duration_minutes ? ` · ${service.duration_minutes} min` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="booking-date">Day</Label>
            <Input
              id="booking-date"
              type="date"
              min={todayIso()}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setSlot(null);
              }}
            />
          </div>
          <div>
            <p className="text-sm font-medium">Time</p>
            {slots.isLoading ? (
              <p className="mt-1 text-sm text-muted-foreground">Checking free times…</p>
            ) : slots.isError ? (
              <p className="mt-1 text-sm text-destructive">
                Free times could not be loaded. Try another day.
              </p>
            ) : (slots.data ?? []).length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">
                No free times on this day. Try another day.
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {(slots.data ?? []).map((value) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant={slot === value ? "default" : "outline"}
                    onClick={() => setSlot(value)}
                  >
                    {new Intl.DateTimeFormat("en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "Africa/Harare",
                    }).format(new Date(value))}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <ContactFields name={name} phone={phone} setName={setName} setPhone={setPhone} />
          <div className="space-y-1.5">
            <Label htmlFor="booking-notes">Anything they should know (optional)</Label>
            <Textarea
              id="booking-notes"
              value={notes}
              maxLength={1000}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <AdultBox checked={adult} onChange={setAdult} />
          <p className="text-xs text-muted-foreground">{MONEY_NOTE}</p>
        </div>
        <DialogFooter>
          <Button disabled={!ready || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? "Sending…" : "Send booking request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function QuoteDialog({
  slugs,
  names,
  service,
  open,
  onOpenChange,
  onSent,
}: {
  slugs: string[];
  names: string[];
  service: PublicService | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent?: () => void;
}) {
  const navigate = useNavigate();
  const send = useServerFn(requestTalentQuotesFn);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [adult, setAdult] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      send({
        data: {
          slugs,
          serviceId: service?.id ?? null,
          name,
          phone,
          description,
          preferredDate: preferredDate || null,
          adultConfirmed: adult as true,
        },
      }),
    onSuccess: (result) => {
      toast.success(
        result.sent === 1
          ? "Request sent. Replies will come to your messages."
          : `Request sent to ${result.sent} people. Replies will come to your messages.`,
      );
      onOpenChange(false);
      onSent?.();
      void navigate({ to: "/requests" });
    },
    onError: (error) => toast.error(readableError(error as Error, "Your request was not sent.")),
  });

  const ready =
    slugs.length > 0 &&
    name.trim().length >= 2 &&
    phone.trim() &&
    description.trim().length >= 10 &&
    adult;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ask for a quote</DialogTitle>
          <DialogDescription>
            {service ? `${service.name} from ` : "Sent to "}
            {names.join(", ")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="quote-description">What do you need?</Label>
            <Textarea
              id="quote-description"
              rows={4}
              value={description}
              maxLength={2000}
              placeholder="The event or job, where it is, and how many people"
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quote-date">Preferred date (optional)</Label>
            <Input
              id="quote-date"
              type="date"
              min={todayIso()}
              value={preferredDate}
              onChange={(e) => setPreferredDate(e.target.value)}
            />
          </div>
          <ContactFields name={name} phone={phone} setName={setName} setPhone={setPhone} />
          <AdultBox checked={adult} onChange={setAdult} />
          <p className="text-xs text-muted-foreground">{MONEY_NOTE}</p>
        </div>
        <DialogFooter>
          <Button disabled={!ready || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? "Sending…" : "Send request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TalentServicesSection({
  slug,
  displayName,
  services,
}: {
  slug: string;
  displayName: string;
  services: PublicService[];
}) {
  const signedIn = useSignedIn();
  const [booking, setBooking] = useState<PublicService | null>(null);
  const [quoteFor, setQuoteFor] = useState<PublicService | null | undefined>(undefined);

  return (
    <section id="services">
      <h2 className="text-lg font-semibold">Services</h2>
      {services.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No services listed yet. You can still ask for a quote.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
          {services.map((service) => {
            const bookable = service.requires_booking && service.pricing_type !== "quote";
            return (
              <li key={service.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{service.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatTalentPrice(service.price, service.currency, service.pricing_type)}
                    {service.duration_minutes && bookable
                      ? ` · ${service.duration_minutes} min`
                      : ""}
                  </p>
                  {service.description ? (
                    <p className="mt-1 text-sm">{service.description}</p>
                  ) : null}
                </div>
                {signedIn === false ? (
                  <SignInLink slug={slug}>Sign in to {bookable ? "book" : "ask"}</SignInLink>
                ) : bookable ? (
                  <Button disabled={signedIn === undefined} onClick={() => setBooking(service)}>
                    Book
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    disabled={signedIn === undefined}
                    onClick={() => setQuoteFor(service)}
                  >
                    Ask for a quote
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3">
        {signedIn === false ? (
          <SignInLink slug={slug}>Sign in to ask for a quote</SignInLink>
        ) : (
          <Button
            variant="outline"
            disabled={signedIn === undefined}
            onClick={() => setQuoteFor(null)}
          >
            Ask {displayName} for a quote
          </Button>
        )}
      </div>
      {booking ? (
        <BookDialog
          slug={slug}
          service={booking}
          open
          onOpenChange={(open) => (open ? null : setBooking(null))}
        />
      ) : null}
      {quoteFor !== undefined ? (
        <QuoteDialog
          slugs={[slug]}
          names={[displayName]}
          service={quoteFor}
          open
          onOpenChange={(open) => (open ? null : setQuoteFor(undefined))}
        />
      ) : null}
    </section>
  );
}

function Stars({ value }: { value: number }) {
  const rounded = Math.round(value);
  return (
    <span aria-label={`${value} out of 5`} className="tracking-tight">
      {"★".repeat(rounded)}
      <span className="text-muted-foreground">{"★".repeat(5 - rounded)}</span>
    </span>
  );
}

export function TalentReviewsSection({ reviews }: { reviews: PublicReviews }) {
  return (
    <section>
      <h2 className="text-lg font-semibold">Reviews</h2>
      {reviews.count === 0 || reviews.average === null ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No reviews yet. Only people who completed a booking can leave one.
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm">
            <Stars value={reviews.average} /> {reviews.average.toFixed(1)} from {reviews.count}{" "}
            {reviews.count === 1 ? "review" : "reviews"} after completed bookings
          </p>
          <ul className="mt-3 space-y-3">
            {reviews.items.map((item) => (
              <li key={item.id} className="rounded-xl border border-border p-3 text-sm">
                <p>
                  <Stars value={item.rating} />{" "}
                  <span className="font-medium">{item.display_name}</span>
                  <span className="text-muted-foreground">
                    {" · "}
                    {friendlyDateTime(item.created_at).split(",")[0]}
                  </span>
                </p>
                <p className="mt-1 whitespace-pre-line">{item.body}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function ReportButton({
  targetKind,
  targetId,
  label,
  redirectSlug,
}: {
  targetKind: "profile" | "conversation";
  targetId: string;
  label: string;
  redirectSlug?: string;
}) {
  const signedIn = useSignedIn();
  const report = useServerFn(reportContentFn);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number] | null>(null);
  const [detail, setDetail] = useState("");
  const mutation = useMutation({
    mutationFn: () => report({ data: { targetKind, targetId, reason: reason!, detail } }),
    onSuccess: () => {
      toast.success("Thank you. Our team will look at this.");
      setOpen(false);
    },
    onError: (error) => toast.error(readableError(error as Error, "Your report was not sent.")),
  });

  if (signedIn === false) {
    return (
      <Link
        to="/auth"
        search={{
          mode: "signin",
          redirect: redirectSlug ? `/talent/${redirectSlug}` : "/discover",
        }}
        className="text-xs text-muted-foreground underline"
      >
        Sign in to report
      </Link>
    );
  }

  return (
    <>
      <button
        type="button"
        className="text-xs text-muted-foreground underline"
        onClick={() => setOpen(true)}
        disabled={signedIn === undefined}
      >
        {label}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>Our team reads every report.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {REPORT_REASONS.map((value) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="report-reason"
                  checked={reason === value}
                  onChange={() => setReason(value)}
                />
                {REPORT_REASON_LABEL[value]}
              </label>
            ))}
            <Textarea
              value={detail}
              maxLength={1000}
              placeholder="What happened? (optional)"
              onChange={(e) => setDetail(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button disabled={!reason || mutation.isPending} onClick={() => mutation.mutate()}>
              {mutation.isPending ? "Sending…" : "Send report"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
