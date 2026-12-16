import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/lib/brand";
import { TALENT_CATEGORIES } from "@/lib/talent-categories";
import {
  AVAILABILITY_LABEL,
  DISCOVER_PAGE_SIZE,
  QUOTE_MAX_TALENTS,
  formatTalentPrice,
  WORK_MODES,
  WORK_MODE_LABEL,
  discoverSearchSchema,
  type DiscoverResult,
  type DiscoverSearch,
} from "@/lib/talent/talent.contract";
import { searchTalentFn } from "@/lib/talent/talent.functions";
import { QuoteDialog } from "@/components/talent/talent-requests";
import { useSignedIn } from "@/hooks/use-signed-in";

const EMPTY: DiscoverResult = { total: 0, results: [] };

function categoryLabel(slug: string): string {
  for (const main of TALENT_CATEGORIES) {
    if (main.slug === slug) return main.name;
    const child = main.subcategories.find((item) => item.slug === slug);
    if (child) return child.name;
  }
  return "";
}

export const Route = createFileRoute("/discover")({
  validateSearch: (search: Record<string, unknown>) => discoverSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    try {
      return { result: await searchTalentFn({ data: deps }), failed: false };
    } catch (error) {
      console.error("[businessos] discover", error);
      return { result: EMPTY, failed: true };
    }
  },
  head: ({ match }) => {
    const label = categoryLabel(match.search.category);
    const place = match.search.city ? ` in ${match.search.city}` : "";
    const title = `${label || "Talent"}${place} | ${BRAND.name}`;
    const description = `Find ${(label || "talent").toLowerCase()}${place} on ${BRAND.name}. See real work, what has been checked, and how to book.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: DiscoverPage,
});

function DiscoverPage() {
  const search = Route.useSearch();
  const { result, failed } = Route.useLoaderData();
  const navigate = useNavigate({ from: "/discover" });
  const [query, setQuery] = useState(search.q);
  const [city, setCity] = useState(search.city);
  const signedIn = useSignedIn();
  const [picked, setPicked] = useState<{ slug: string; name: string }[]>([]);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const toggle = (slug: string, name: string) =>
    setPicked((prev) =>
      prev.some((item) => item.slug === slug)
        ? prev.filter((item) => item.slug !== slug)
        : prev.length >= QUOTE_MAX_TALENTS
          ? prev
          : [...prev, { slug, name }],
    );

  const go = (patch: Partial<DiscoverSearch>) =>
    navigate({ search: (prev) => ({ ...prev, page: 1, ...patch }) });

  const label = categoryLabel(search.category);
  const pages = Math.max(1, Math.ceil(result.total / DISCOVER_PAGE_SIZE));

  return (
    <CustomerShoppingShell>
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
        {label ? label : "Who are you looking for?"}
        {search.city ? ` in ${search.city}` : ""}
      </h1>
      <form
        className="mt-5 grid gap-3 sm:grid-cols-[2fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          go({ q: query.trim(), city: city.trim() });
        }}
      >
        <Input
          value={query}
          maxLength={80}
          placeholder="Photographer, web developer, caterer"
          aria-label="What you need"
          onChange={(event) => setQuery(event.target.value)}
        />
        <Input
          value={city}
          maxLength={80}
          placeholder="City"
          aria-label="City"
          onChange={(event) => setCity(event.target.value)}
        />
        <Button type="submit">Search</Button>
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <select
          aria-label="Category"
          className="h-9 rounded-md border border-border bg-background px-2"
          value={search.category}
          onChange={(event) => go({ category: event.target.value })}
        >
          <option value="">All categories</option>
          {TALENT_CATEGORIES.map((main) => (
            <optgroup key={main.slug} label={main.name}>
              <option value={main.slug}>All of {main.name}</option>
              {main.subcategories.map((child) => (
                <option key={child.slug} value={child.slug}>
                  {child.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <select
          aria-label="How they work"
          className="h-9 rounded-md border border-border bg-background px-2"
          value={search.mode}
          onChange={(event) => go({ mode: event.target.value as DiscoverSearch["mode"] })}
        >
          <option value="">In person or remote</option>
          {WORK_MODES.filter((mode) => mode !== "both").map((mode) => (
            <option key={mode} value={mode}>
              {WORK_MODE_LABEL[mode]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={search.verified}
            onChange={(event) => go({ verified: event.target.checked })}
          />
          Only with checked details
        </label>
        <select
          aria-label="Rating"
          className="h-9 rounded-md border border-border bg-background px-2"
          value={search.rating}
          onChange={(event) => go({ rating: Number(event.target.value) })}
        >
          <option value={0}>Any rating</option>
          <option value={4}>4 stars and up</option>
          <option value={3}>3 stars and up</option>
        </select>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Tick up to {QUOTE_MAX_TALENTS} people to ask them all for a quote at once.
      </p>

      {failed ? (
        <p className="mt-8 text-sm text-destructive">
          Search is not available right now. Please try again in a minute.
        </p>
      ) : result.results.length === 0 ? (
        <div className="mt-10 space-y-3">
          <p className="text-muted-foreground">
            No public profiles match yet. Try a wider search, or list yourself so people can find
            you.
          </p>
          <Button asChild variant="outline">
            <Link to="/signup">Create your profile</Link>
          </Button>
        </div>
      ) : (
        <>
          <p className="mt-6 text-sm text-muted-foreground">
            {result.total} {result.total === 1 ? "profile" : "profiles"}
          </p>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {result.results.map((card) => (
              <li key={card.slug} className="relative">
                <label className="absolute right-2 top-2 z-10 flex items-center gap-1.5 rounded-full bg-background/90 px-2.5 py-1 text-xs shadow">
                  <input
                    type="checkbox"
                    checked={picked.some((item) => item.slug === card.slug)}
                    disabled={
                      !picked.some((item) => item.slug === card.slug) &&
                      picked.length >= QUOTE_MAX_TALENTS
                    }
                    onChange={() => toggle(card.slug, card.display_name)}
                  />
                  Ask for quote
                </label>
                <Link
                  to="/talent/$slug"
                  params={{ slug: card.slug }}
                  className="block overflow-hidden rounded-xl border border-border hover:border-primary"
                >
                  {card.cover_image ? (
                    <img
                      src={card.cover_image}
                      alt=""
                      loading="lazy"
                      className="aspect-[16/9] w-full object-cover"
                    />
                  ) : (
                    <div className="aspect-[16/9] w-full bg-muted" />
                  )}
                  <div className="flex gap-3 p-3">
                    {card.avatar_url ? (
                      <img
                        src={card.avatar_url}
                        alt=""
                        loading="lazy"
                        className="h-10 w-10 shrink-0 rounded-full object-cover"
                      />
                    ) : null}
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{card.display_name}</p>
                      {card.headline ? (
                        <p className="truncate text-sm text-muted-foreground">{card.headline}</p>
                      ) : null}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {[card.category, card.city].filter(Boolean).join(" · ")}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {AVAILABILITY_LABEL[card.availability]}
                        {card.verified_count > 0 ? " · Details checked" : ""}
                      </p>
                      {card.rating_average !== null && card.rating_count > 0 ? (
                        <p className="mt-1 text-xs">
                          ★ {card.rating_average.toFixed(1)} ({card.rating_count})
                        </p>
                      ) : null}
                      {card.from_price !== null ? (
                        <p className="mt-1 text-xs">
                          From {formatTalentPrice(card.from_price, card.currency, "fixed")}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <nav className="mt-6 flex items-center gap-3" aria-label="Pages">
              <Button
                variant="outline"
                disabled={search.page <= 1}
                onClick={() => navigate({ search: (prev) => ({ ...prev, page: search.page - 1 }) })}
              >
                Previous
              </Button>
              <span className="text-sm">
                Page {search.page} of {pages}
              </span>
              <Button
                variant="outline"
                disabled={search.page >= pages}
                onClick={() => navigate({ search: (prev) => ({ ...prev, page: search.page + 1 }) })}
              >
                Next
              </Button>
            </nav>
          ) : null}
        </>
      )}
      {picked.length > 0 ? (
        <div className="sticky bottom-4 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3 shadow-lg">
          <p className="text-sm">
            {picked.length} chosen: {picked.map((item) => item.name).join(", ")}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setPicked([])}>
              Clear
            </Button>
            {signedIn === false ? (
              <Button asChild size="sm">
                <Link to="/auth" search={{ mode: "signin", redirect: "/discover" }}>
                  Sign in to ask
                </Link>
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={signedIn === undefined}
                onClick={() => setQuoteOpen(true)}
              >
                Ask for quotes
              </Button>
            )}
          </div>
        </div>
      ) : null}
      {quoteOpen ? (
        <QuoteDialog
          slugs={picked.map((item) => item.slug)}
          names={picked.map((item) => item.name)}
          service={null}
          open
          onOpenChange={setQuoteOpen}
          onSent={() => setPicked([])}
        />
      ) : null}
    </CustomerShoppingShell>
  );
}
