import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Award,
  Briefcase,
  CalendarDays,
  ExternalLink,
  Handshake,
  MessagesSquare,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyTalentProfileFn, listMyConversationsFn } from "@/lib/talent/talent.functions";
import { opportunitiesSearch } from "@/lib/talent/opportunities.contract";
import { profileCompleteness, projectsSearch } from "@/lib/talent/talent.contract";
import { readableError } from "@/lib/format";

/** The talent's home: profile status first, then where work comes in. */
export function TalentHome({ businessId }: { businessId: string }) {
  const loadProfile = useServerFn(getMyTalentProfileFn);
  const loadConversations = useServerFn(listMyConversationsFn);
  const profile = useQuery({
    queryKey: ["talent-profile", businessId],
    queryFn: () => loadProfile({ data: { businessId } }),
  });
  const conversations = useQuery({
    queryKey: ["talent-conversations", businessId],
    queryFn: () => loadConversations({ data: { businessId } }),
  });

  const data = profile.data ?? null;
  const completeness = profileCompleteness(data);
  const unread = (conversations.data ?? []).filter((item) => item.unread).length;

  const links = [
    { to: "/bookings" as const, label: "Bookings and quote requests", icon: CalendarDays },
    {
      to: "/messages" as const,
      label: unread > 0 ? `Messages (${unread} unread)` : "Messages",
      icon: MessagesSquare,
    },
    { to: "/services" as const, label: "Services and prices", icon: Briefcase },
    { to: "/proposals" as const, label: "My project bids", icon: Handshake },
    { to: "/applications" as const, label: "My applications", icon: Award },
  ];

  return (
    <div className="flex flex-col gap-6">
      <section className="surface p-5" aria-labelledby="talent-profile-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <UserRound className="mt-0.5 size-6 text-primary" aria-hidden="true" />
            <div>
              <h2 id="talent-profile-heading" className="text-base font-semibold">
                Your talent profile
              </h2>
              {profile.isLoading ? (
                <Skeleton className="mt-2 h-4 w-56" />
              ) : profile.isError ? (
                <p role="alert" className="mt-1 text-sm text-destructive">
                  {readableError(profile.error, "Your profile could not be loaded.")}
                </p>
              ) : data?.is_published ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  Live on Kwetuu. {completeness.done} of {completeness.total} profile steps done.
                </p>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">
                  Not published yet, so clients cannot find you. {completeness.done} of{" "}
                  {completeness.total} profile steps done.
                </p>
              )}
              {completeness.missing.length > 0 && !profile.isLoading && !profile.isError ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Still to add: {completeness.missing.slice(0, 3).join(", ")}.
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {data?.is_published && data.slug ? (
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link to="/talent/$slug" params={{ slug: data.slug }}>
                  View public profile <ExternalLink className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
            <Button asChild size="sm">
              <Link to="/profile">{data?.is_published ? "Edit profile" : "Finish my profile"}</Link>
            </Button>
          </div>
        </div>
      </section>

      <section aria-labelledby="talent-work-heading">
        <h2 id="talent-work-heading" className="mb-3 text-base font-semibold">
          Your work
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {links.map((item) => (
            <li key={item.to}>
              <Link
                to={item.to}
                className="surface flex min-h-14 items-center gap-3 p-4 text-sm font-medium transition-colors hover:border-primary"
              >
                <item.icon className="size-5 text-primary" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="surface p-5" aria-labelledby="talent-find-heading">
        <h2 id="talent-find-heading" className="text-base font-semibold">
          Find more work
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Bid on projects people have posted, or apply for calls from verified organisations.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/projects" search={projectsSearch()}>
              Open projects
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/opportunities" search={opportunitiesSearch()}>
              Opportunities
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
