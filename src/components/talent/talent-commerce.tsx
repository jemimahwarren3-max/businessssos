import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { formatMoney, readableError } from "@/lib/format";
import {
  FULFILMENT_CHOICES,
  FULFILMENT_CHOICE_LABEL,
  type TalentProduct,
} from "@/lib/talent/talent.contract";
import { requestCustomOrderFn } from "@/lib/talent/talent-commerce.functions";
import { COMMERCE_MONEY_NOTE, todayIso } from "./request-helpers";
import { AdultBox, ContactFields, SignInLink } from "./talent-requests";

export function CustomOrderDialog({
  slug,
  displayName,
  product,
  open,
  onOpenChange,
}: {
  slug: string;
  displayName: string;
  product: TalentProduct | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const send = useServerFn(requestCustomOrderFn);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState("");
  const [neededBy, setNeededBy] = useState("");
  const [fulfilment, setFulfilment] = useState<(typeof FULFILMENT_CHOICES)[number]>("either");
  const [adult, setAdult] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      send({
        data: {
          slug,
          productId: product?.id ?? null,
          name,
          phone,
          description,
          neededBy: neededBy || null,
          fulfilment,
          adultConfirmed: adult as true,
        },
      }),
    onSuccess: (result) => {
      toast.success("Request sent. The price and updates will come to your messages.");
      onOpenChange(false);
      void navigate({ to: "/conversation/$id", params: { id: result.conversation_id } });
    },
    onError: (error) => toast.error(readableError(error as Error, "Your request was not sent.")),
  });

  const ready = name.trim().length >= 2 && phone.trim() && description.trim().length >= 10 && adult;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ask for a custom order</DialogTitle>
          <DialogDescription>
            {product ? `Based on ${product.name}, from ` : "From "}
            {displayName}. They will reply with a price.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="custom-description">What would you like made?</Label>
            <Textarea
              id="custom-description"
              rows={4}
              value={description}
              maxLength={2000}
              placeholder="Size, colours, quantity and anything else that matters"
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="custom-date">Needed by (optional)</Label>
            <Input
              id="custom-date"
              type="date"
              min={todayIso()}
              value={neededBy}
              onChange={(e) => setNeededBy(e.target.value)}
            />
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Collection or delivery</legend>
            <div className="flex flex-wrap gap-2">
              {FULFILMENT_CHOICES.map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  size="sm"
                  variant={fulfilment === choice ? "default" : "outline"}
                  aria-pressed={fulfilment === choice}
                  onClick={() => setFulfilment(choice)}
                >
                  {FULFILMENT_CHOICE_LABEL[choice]}
                </Button>
              ))}
            </div>
          </fieldset>
          <ContactFields name={name} phone={phone} setName={setName} setPhone={setPhone} />
          <AdultBox checked={adult} onChange={setAdult} />
          <p className="text-xs text-muted-foreground">{COMMERCE_MONEY_NOTE}</p>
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

export function TalentProductsSection({
  slug,
  displayName,
  storefrontSlug,
  products,
}: {
  slug: string;
  displayName: string;
  storefrontSlug: string;
  products: TalentProduct[];
}) {
  const signedIn = useSignedIn();
  const [customFor, setCustomFor] = useState<TalentProduct | null | undefined>(undefined);

  return (
    <section id="products">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Products</h2>
        <div className="flex flex-wrap gap-2">
          {signedIn === false ? (
            <SignInLink slug={slug}>Sign in to ask for a custom order</SignInLink>
          ) : (
            <Button
              variant="outline"
              disabled={signedIn === undefined}
              onClick={() => setCustomFor(null)}
            >
              Ask for a custom order
            </Button>
          )}
          <Button asChild variant="ghost">
            <a href={`/store/${storefrontSlug}`}>See the full shop</a>
          </Button>
        </div>
      </div>
      {products.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No products listed yet. You can still ask for something made for you.
        </p>
      ) : (
        <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((product) => (
            <li
              key={product.id}
              className="flex flex-col overflow-hidden rounded-xl border border-border"
            >
              <a href={`/store/${storefrontSlug}/products/${product.slug}`} className="block">
                {product.imageUrl ? (
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    loading="lazy"
                    className="aspect-square w-full object-cover"
                  />
                ) : (
                  <div className="aspect-square w-full bg-muted" aria-hidden />
                )}
                <div className="p-3">
                  <p className="font-medium">{product.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatMoney(product.price, product.currency)}
                    {product.available ? "" : " · Sold out"}
                  </p>
                </div>
              </a>
              {signedIn ? (
                <div className="mt-auto px-3 pb-3">
                  <Button size="sm" variant="outline" onClick={() => setCustomFor(product)}>
                    Ask for a custom one
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {customFor !== undefined ? (
        <CustomOrderDialog
          slug={slug}
          displayName={displayName}
          product={customFor}
          open
          onOpenChange={(open) => {
            if (!open) setCustomFor(undefined);
          }}
        />
      ) : null}
    </section>
  );
}
