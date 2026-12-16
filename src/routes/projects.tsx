import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { CategorySelect } from "@/components/talent/project-bits";
import { PROJECT_MONEY_NOTE, projectFacts } from "@/components/talent/request-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/lib/brand";
import { friendlyDate } from "@/lib/format";
import {
  PROJECT_PAGE_SIZE,
  WORK_MODES,
  WORK_MODE_LABEL,
  projectsSearchSchema,
  type ProjectList,
  type ProjectsSearch,
} from "@/lib/talent/talent.contract";
import { listPublicProjectsFn } from "@/lib/talent/projects.functions";

const EMPTY: ProjectList = { total: 0, projects: [] };

export const Route = createFileRoute("/projects")({
  validateSearch: (search: Record<string, unknown>) => projectsSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    try {
      return { result: await listPublicProjectsFn({ data: deps }), failed: false };
    } catch (error) {
      console.error("[businessos] projects", error);
      return { result: EMPTY, failed: true };
    }
  },
  head: () => {
    const title = `Projects looking for talent | ${BRAND.name}`;
    const description = `Open projects from people and organisations who want to hire talent on ${BRAND.name}. Send a proposal with your price and timeline.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: ProjectsPage,
});

function ProjectsPage() {
  const search = Route.useSearch();
  const { result, failed } = Route.useLoaderData();
  const navigate = useNavigate({ from: "/projects" });
  const [query, setQuery] = useState(search.q);
  const go = (patch: Partial<ProjectsSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch, page: patch.page ?? 1 }) });
  const pages = Math.max(1, Math.ceil(result.total / PROJECT_PAGE_SIZE));

  return (
    <CustomerShoppingShell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Projects looking for talent</h1>
          <p className="mt-1 text-muted-foreground">
            Newest first. Send a proposal from your talent profile.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/my-projects">Post a project</Link>
        </Button>
      </div>

      <form
        className="mt-6 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          go({ q: query.trim() });
        }}
      >
        <Input
          value={query}
          maxLength={80}
          placeholder="Search projects, for example logo or wedding"
          aria-label="Search projects"
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="submit">Search</Button>
      </form>

      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:max-w-xl">
        <CategorySelect
          value={search.category}
          emptyLabel="All categories"
          onChange={(category) => go({ category })}
        />
        <select
          aria-label="Where the work happens"
          className="h-9 rounded-md border border-border bg-background px-2"
          value={search.mode}
          onChange={(event) => go({ mode: event.target.value as ProjectsSearch["mode"] })}
        >
          <option value="">In person or remote</option>
          {WORK_MODES.filter((mode) => mode !== "both").map((mode) => (
            <option key={mode} value={mode}>
              {WORK_MODE_LABEL[mode]}
            </option>
          ))}
        </select>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">{PROJECT_MONEY_NOTE}</p>

      {failed ? (
        <p className="mt-8 text-destructive">Projects could not be loaded. Please try again.</p>
      ) : result.projects.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-border p-6">
          <p className="font-medium">No open projects match yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Try another search, or post your own project so talent can send proposals.
          </p>
        </div>
      ) : (
        <>
          <p className="mt-6 text-sm text-muted-foreground">
            {result.total} open {result.total === 1 ? "project" : "projects"}
          </p>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {result.projects.map((project) => (
              <li key={project.id}>
                <Link
                  to="/projects/$id"
                  params={{ id: project.id }}
                  className="block h-full rounded-xl border border-border p-4 transition-colors hover:border-foreground/30"
                >
                  <p className="font-semibold">{project.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {project.organisation_name || "Private client"} · Posted{" "}
                    {friendlyDate(project.created_at)}
                  </p>
                  <p className="mt-2 line-clamp-3 text-sm">{project.description}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {projectFacts(project).join(" · ")}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <nav className="mt-6 flex items-center gap-3" aria-label="Pages">
              <Button
                variant="outline"
                disabled={search.page <= 1}
                onClick={() => go({ page: search.page - 1 })}
              >
                Previous
              </Button>
              <span className="text-sm">
                Page {search.page} of {pages}
              </span>
              <Button
                variant="outline"
                disabled={search.page >= pages}
                onClick={() => go({ page: search.page + 1 })}
              >
                Next
              </Button>
            </nav>
          ) : null}
        </>
      )}
    </CustomerShoppingShell>
  );
}
