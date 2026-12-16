import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import { configuredPlatformOrigin } from "@/lib/storefront/host";
import {
  AVAILABILITY_LABEL,
  VERIFICATION_LABEL,
  discoverSearch,
  WORK_MODE_LABEL,
  type TalentProfile,
} from "@/lib/talent/talent.contract";
import {
  getPublicTalentProfileFn,
  getPublicTalentReviewsFn,
  getPublicTalentServicesFn,
} from "@/lib/talent/talent.functions";
import {
  ReportButton,
  TalentReviewsSection,
  TalentServicesSection,
} from "@/components/talent/talent-requests";
import { TalentProductsSection } from "@/components/talent/talent-commerce";
import { getTalentProductsFn } from "@/lib/talent/talent-commerce.functions";

function talentUrl(slug: string): string {
  return `${configuredPlatformOrigin() ?? "http://localhost:8080"}/talent/${slug}`;
}

function summary(profile: TalentProfile): string {
  const parts = [profile.headline, profile.city].filter(Boolean).join(", ");
  return (parts || profile.bio || `${profile.display_name} on ${BRAND.name}`).slice(0, 180);
}

export const Route = createFileRoute("/talent/$slug")({
  loader: async ({ params }) => {
    const profile = await getPublicTalentProfileFn({ data: { slug: params.slug } });
    if (!profile) throw notFound();
    const storefrontSlug = profile.storefront_slug;
    const [services, reviews, products] = await Promise.all([
      getPublicTalentServicesFn({ data: { slug: params.slug } }).catch((error: unknown) => {
        console.error("[businessos] talent services", error);
        return null;
      }),
      getPublicTalentReviewsFn({ data: { slug: params.slug } }).catch((error: unknown) => {
        console.error("[businessos] talent reviews", error);
        return null;
      }),
      storefrontSlug
        ? getTalentProductsFn({ data: { storefrontSlug } }).catch((error: unknown) => {
            console.error("[businessos] talent products", error);
            return null;
          })
        : Promise.resolve(null),
    ]);
    return { profile, services, reviews, products };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: `Talent | ${BRAND.name}` }] };
    const { profile } = loaderData;
    const title = `${profile.display_name}${profile.headline ? `, ${profile.headline}` : ""}`;
    const description = summary(profile);
    const image = profile.cover_url || profile.avatar_url || profile.portfolio[0]?.media_url || "";
    const url = talentUrl(profile.slug);
    const jsonLd = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Person",
      name: profile.display_name,
      description,
      url,
      ...(profile.avatar_url ? { image: profile.avatar_url } : {}),
      ...(profile.city
        ? { address: { "@type": "PostalAddress", addressLocality: profile.city } }
        : {}),
      ...(profile.skills.length ? { knowsAbout: profile.skills } : {}),
    }).replace(/</g, "\\u003c");
    return {
      meta: [
        { title: `${title} | ${BRAND.name}` },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { property: "og:url", content: url },
        ...(image ? [{ property: "og:image", content: image }] : []),
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
      ],
      scripts: [{ type: "application/ld+json", children: jsonLd }],
      links: [{ rel: "canonical", href: url }],
    };
  },
  notFoundComponent: TalentNotFound,
  component: TalentPage,
});

function TalentNotFound() {
  return (
    <CustomerShoppingShell>
      <h1 className="text-2xl font-bold">This profile is not available</h1>
      <p className="mt-2 text-muted-foreground">
        The link may be wrong, or the person has not made their profile public.
      </p>
      <Button asChild className="mt-6">
        <Link to="/discover" search={discoverSearch()}>
          Find other talent
        </Link>
      </Button>
    </CustomerShoppingShell>
  );
}

function TalentPage() {
  const { profile, services, reviews, products } = Route.useLoaderData();
  const shareText = encodeURIComponent(
    `${profile.display_name} on ${BRAND.name}: ${talentUrl(profile.slug)}`,
  );
  const links = Object.entries(profile.social_links).filter(([, value]) =>
    /^https:\/\//.test(value),
  );

  return (
    <CustomerShoppingShell>
      <article className="space-y-8">
        <header className="overflow-hidden rounded-2xl border border-border">
          {profile.cover_url ? (
            <img src={profile.cover_url} alt="" className="h-40 w-full object-cover sm:h-56" />
          ) : (
            <div className="h-24 bg-muted sm:h-32" />
          )}
          <div className="flex flex-wrap items-end gap-4 p-4 sm:p-6">
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile.display_name}
                className="-mt-16 h-24 w-24 rounded-full border-4 border-background object-cover"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                {profile.display_name}
              </h1>
              {profile.headline ? (
                <p className="mt-1 text-muted-foreground">{profile.headline}</p>
              ) : null}
              <p className="mt-2 text-sm text-muted-foreground">
                {[profile.city, profile.country].filter(Boolean).join(", ")}
                {" · "}
                {WORK_MODE_LABEL[profile.work_mode]}
                {" · "}
                {AVAILABILITY_LABEL[profile.availability]}
                {reviews && reviews.average !== null && reviews.count > 0
                  ? ` · ★ ${reviews.average.toFixed(1)} (${reviews.count})`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <a href="#services">Book or ask</a>
              </Button>
              {profile.storefront_slug ? (
                <Button asChild variant="outline">
                  <a href={`/store/${profile.storefront_slug}`}>Visit shop</a>
                </Button>
              ) : null}
              <Button asChild variant="outline">
                <a
                  href={`https://wa.me/?text=${shareText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Share on WhatsApp
                </a>
              </Button>
            </div>
          </div>
        </header>

        {profile.verifications.length > 0 ? (
          <section aria-label="What has been checked">
            <ul className="flex flex-wrap gap-2">
              {profile.verifications.map((item) => (
                <li
                  key={item.kind}
                  className="rounded-full border border-border px-3 py-1 text-xs"
                  title={`Checked by the ${BRAND.name} team`}
                >
                  {VERIFICATION_LABEL[item.kind]}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              Badges show only what our team checked. They do not guarantee a booking or payment.
            </p>
          </section>
        ) : null}

        {profile.bio ? (
          <section>
            <h2 className="text-lg font-semibold">About</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{profile.bio}</p>
            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
              {profile.years_experience !== null ? (
                <div>
                  <dt className="text-muted-foreground">Experience</dt>
                  <dd>
                    {profile.years_experience} {profile.years_experience === 1 ? "year" : "years"}
                  </dd>
                </div>
              ) : null}
              {profile.service_area ? (
                <div>
                  <dt className="text-muted-foreground">Areas covered</dt>
                  <dd>{profile.service_area}</dd>
                </div>
              ) : null}
              {profile.languages.length ? (
                <div>
                  <dt className="text-muted-foreground">Languages</dt>
                  <dd>{profile.languages.join(", ")}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        ) : null}

        {profile.categories.length || profile.skills.length ? (
          <section>
            <h2 className="text-lg font-semibold">Skills</h2>
            <ul className="mt-2 flex flex-wrap gap-2">
              {profile.categories.map((category) => (
                <li key={category.slug}>
                  <Link
                    to="/discover"
                    search={discoverSearch({ category: category.slug })}
                    className="rounded-full bg-accent px-3 py-1 text-xs"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
              {profile.skills.map((skill) => (
                <li key={skill} className="rounded-full border border-border px-3 py-1 text-xs">
                  {skill}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {services ? (
          <TalentServicesSection
            slug={profile.slug}
            displayName={profile.display_name}
            services={services}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Services could not be loaded right now. Please refresh the page.
          </p>
        )}

        {profile.storefront_slug && products ? (
          <TalentProductsSection
            slug={profile.slug}
            displayName={profile.display_name}
            storefrontSlug={profile.storefront_slug}
            products={products}
          />
        ) : null}

        {profile.portfolio.length ? (
          <section>
            <h2 className="text-lg font-semibold">Work</h2>
            <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {profile.portfolio.map((item) => (
                <li key={item.id} className="overflow-hidden rounded-xl border border-border">
                  {item.media_url ? (
                    <img
                      src={item.media_url}
                      alt={item.title}
                      loading="lazy"
                      className="aspect-[4/3] w-full object-cover"
                    />
                  ) : null}
                  <div className="space-y-1 p-3">
                    <p className="text-sm font-medium">{item.title}</p>
                    {item.description ? (
                      <p className="text-xs text-muted-foreground">{item.description}</p>
                    ) : null}
                    {item.link_url ? (
                      <a
                        href={item.link_url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="text-xs underline"
                      >
                        Open
                      </a>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {profile.achievements.length ? (
          <section>
            <h2 className="text-lg font-semibold">Awards and qualifications</h2>
            <ul className="mt-2 space-y-1 text-sm">
              {profile.achievements.map((item) => (
                <li key={item.id}>
                  {item.title}
                  {item.issuer ? `, ${item.issuer}` : ""}
                  {item.year ? ` (${item.year})` : ""}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {links.length ? (
          <section>
            <h2 className="text-lg font-semibold">Find me online</h2>
            <ul className="mt-2 flex flex-wrap gap-3 text-sm">
              {links.map(([key, value]) => (
                <li key={key}>
                  <a
                    href={value}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="underline"
                  >
                    {key === "x" ? "X" : key.charAt(0).toUpperCase() + key.slice(1)}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {reviews ? <TalentReviewsSection reviews={reviews} /> : null}

        <footer className="border-t border-border pt-4">
          <ReportButton
            targetKind="profile"
            targetId={profile.business_id}
            label="Report this profile"
            redirectSlug={profile.slug}
          />
        </footer>
      </article>
    </CustomerShoppingShell>
  );
}
