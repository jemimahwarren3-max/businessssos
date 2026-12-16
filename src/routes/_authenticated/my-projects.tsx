import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { CategorySelect } from "@/components/talent/project-bits";
import { PROJECT_MONEY_NOTE, projectFacts, todayIso } from "@/components/talent/request-helpers";
import { AdultBox } from "@/components/talent/talent-requests";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney, friendlyDate, readableError } from "@/lib/format";
import {
  PROJECT_CURRENCIES,
  PROJECT_STATUS_LABEL,
  PROPOSAL_STATUS_LABEL,
  WORK_MODES,
  WORK_MODE_LABEL,
  type MyProjects,
} from "@/lib/talent/talent.contract";
import {
  decideProposalFn,
  getMyProjectsFn,
  saveProjectFn,
  setMyProjectStatusFn,
} from "@/lib/talent/projects.functions";

export const Route = createFileRoute("/_authenticated/my-projects")({
  head: () => ({ meta: [{ title: "My projects | Kwetuu" }] }),
  component: MyProjectsPage,
});

type Project = MyProjects[number];
type Proposal = Project["proposals"][number];
type Mode = (typeof WORK_MODES)[number];
type Currency = (typeof PROJECT_CURRENCIES)[number];

const MY_PROJECTS_KEY = ["my-projects"] as const;

function ProjectForm({ project, onDone }: { project: Project | null; onDone: () => void }) {
  const save = useServerFn(saveProjectFn);
  const [organisationName, setOrganisationName] = useState(project?.organisation_name ?? "");
  const [title, setTitle] = useState(project?.title ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [categorySlug, setCategorySlug] = useState(project?.category_slug ?? "");
  const [city, setCity] = useState(project?.city ?? "");
  const [workMode, setWorkMode] = useState<Mode>(project?.work_mode ?? "both");
  const [budgetMin, setBudgetMin] = useState(project?.budget_min?.toString() ?? "");
  const [budgetMax, setBudgetMax] = useState(project?.budget_max?.toString() ?? "");
  const [currency, setCurrency] = useState<Currency>(
    (PROJECT_CURRENCIES as readonly string[]).includes(project?.currency ?? "")
      ? (project!.currency as Currency)
      : "USD",
  );
  const [applyBy, setApplyBy] = useState(project?.apply_by ?? "");
  const [startsOn, setStartsOn] = useState(project?.starts_on ?? "");
  const [adult, setAdult] = useState(Boolean(project));

  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          projectId: project?.id ?? null,
          organisationName,
          title,
          description,
          categorySlug,
          city,
          workMode,
          budgetMin: budgetMin || null,
          budgetMax: budgetMax || null,
          currency,
          applyBy: applyBy || null,
          startsOn: startsOn || null,
          adultConfirmed: adult as true,
        },
      }),
    onSuccess: () => {
      toast.success(
        project ? "Project updated." : "Project posted. Talent can now send proposals.",
      );
      onDone();
    },
    onError: (error) => toast.error(readableError(error as Error, "The project was not saved.")),
  });
  const ready = title.trim().length >= 5 && description.trim().length >= 30 && adult;

  return (
    <div className="space-y-4 rounded-xl border border-border p-4">
      <h2 className="font-semibold">{project ? "Edit project" : "Post a project"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="project-title">Title</Label>
          <Input
            id="project-title"
            maxLength={120}
            value={title}
            placeholder="For example logo for a festival"
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="project-org">Organisation (optional)</Label>
          <Input
            id="project-org"
            maxLength={120}
            value={organisationName}
            placeholder="Leave empty to post as a private client"
            onChange={(e) => setOrganisationName(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="project-description">What you need</Label>
        <Textarea
          id="project-description"
          rows={6}
          maxLength={4000}
          value={description}
          placeholder="The work, what a good result looks like, and anything talent should know."
          onChange={(e) => setDescription(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">At least 30 characters.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="project-category">Category</Label>
          <CategorySelect
            id="project-category"
            value={categorySlug}
            emptyLabel="Choose a category"
            onChange={setCategorySlug}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="project-mode">Where the work happens</Label>
          <select
            id="project-mode"
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
            value={workMode}
            onChange={(e) => setWorkMode(e.target.value as Mode)}
          >
            {WORK_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {WORK_MODE_LABEL[mode]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="project-city">Town or city (optional)</Label>
          <Input
            id="project-city"
            maxLength={80}
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="project-currency">Currency</Label>
          <select
            id="project-currency"
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as Currency)}
          >
            {PROJECT_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="project-min">Budget from (optional)</Label>
          <Input
            id="project-min"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={budgetMin}
            onChange={(e) => setBudgetMin(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="project-max">Budget up to (optional)</Label>
          <Input
            id="project-max"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={budgetMax}
            onChange={(e) => setBudgetMax(e.target.value)}
          />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="project-apply">Proposals close on (optional)</Label>
          <Input
            id="project-apply"
            type="date"
            min={todayIso()}
            value={applyBy}
            onChange={(e) => setApplyBy(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="project-start">Work starts on (optional)</Label>
          <Input
            id="project-start"
            type="date"
            value={startsOn}
            onChange={(e) => setStartsOn(e.target.value)}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{PROJECT_MONEY_NOTE}</p>
      {!project ? <AdultBox checked={adult} onChange={setAdult} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!ready || mutation.isPending} onClick={() => mutation.mutate()}>
          {project ? "Save changes" : "Post project"}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function ProposalRow({
  proposal,
  project,
  refresh,
}: {
  proposal: Proposal;
  project: Project;
  refresh: () => void;
}) {
  const decide = useServerFn(decideProposalFn);
  const mutation = useMutation({
    mutationFn: (status: "shortlisted" | "declined" | "hired") =>
      decide({ data: { proposalId: proposal.id, status } }),
    onSuccess: () => {
      toast.success("Proposal updated.");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "That did not work.")),
  });
  const open = proposal.status === "submitted" || proposal.status === "shortlisted";
  const canHire = open && project.status !== "hired" && project.status !== "cancelled";

  return (
    <li className="rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {proposal.talent_slug ? (
              <Link
                to="/talent/$slug"
                params={{ slug: proposal.talent_slug }}
                className="underline"
              >
                {proposal.talent_name}
              </Link>
            ) : (
              proposal.talent_name
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            {friendlyDate(proposal.created_at)} · {PROPOSAL_STATUS_LABEL[proposal.status]}
            {proposal.price !== null ? ` · ${formatMoney(proposal.price, project.currency)}` : ""}
            {proposal.timeline ? ` · ${proposal.timeline}` : ""}
          </p>
        </div>
        {proposal.conversation_id ? (
          <Button asChild size="sm" variant="outline">
            <Link to="/conversation/$id" params={{ id: proposal.conversation_id }}>
              Messages
            </Link>
          </Button>
        ) : null}
      </div>
      <p className="mt-2 whitespace-pre-line text-sm">{proposal.message}</p>
      {open ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {proposal.status === "submitted" && project.status !== "hired" ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("shortlisted")}
            >
              Shortlist
            </Button>
          ) : null}
          {canHire ? (
            <Button
              size="sm"
              disabled={mutation.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    `Hire ${proposal.talent_name}? The project stops taking new proposals. You agree the details and payment directly.`,
                  )
                )
                  mutation.mutate("hired");
              }}
            >
              Hire
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate("declined")}
          >
            Decline
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function ProjectCard({
  project,
  onEdit,
  refresh,
}: {
  project: Project;
  onEdit: () => void;
  refresh: () => void;
}) {
  const setStatus = useServerFn(setMyProjectStatusFn);
  const mutation = useMutation({
    mutationFn: (status: "open" | "closed" | "cancelled") =>
      setStatus({ data: { projectId: project.id, status } }),
    onSuccess: () => {
      toast.success("Project updated.");
      refresh();
    },
    onError: (error) => toast.error(readableError(error as Error, "That did not work.")),
  });
  const [showDeclined, setShowDeclined] = useState(false);
  const shown = project.proposals.filter(
    (proposal) => showDeclined || proposal.status !== "declined",
  );
  const declinedCount = project.proposals.length - shown.length;

  return (
    <li className="rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link to="/projects/$id" params={{ id: project.id }} className="font-semibold underline">
            {project.title}
          </Link>
          <p className="text-sm text-muted-foreground">
            Posted {friendlyDate(project.created_at)} · {PROJECT_STATUS_LABEL[project.status]}
            {project.hidden ? " · Hidden by our team after a report" : ""}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{projectFacts(project).join(" · ")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {project.status === "open" ? (
            <>
              <Button size="sm" variant="outline" onClick={onEdit}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => mutation.mutate("closed")}
              >
                Stop proposals
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={mutation.isPending}
                onClick={() => {
                  if (window.confirm("Cancel this project? Talent will no longer see it."))
                    mutation.mutate("cancelled");
                }}
              >
                Cancel project
              </Button>
            </>
          ) : null}
          {project.status === "closed" ? (
            <Button
              size="sm"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("open")}
            >
              Take proposals again
            </Button>
          ) : null}
        </div>
      </div>
      <h3 className="mt-4 text-sm font-semibold">Proposals ({project.proposals.length})</h3>
      {project.proposals.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No proposals yet.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {shown.map((proposal) => (
            <ProposalRow
              key={proposal.id}
              proposal={proposal}
              project={project}
              refresh={refresh}
            />
          ))}
        </ul>
      )}
      {declinedCount > 0 ? (
        <button
          type="button"
          className="mt-2 text-xs text-muted-foreground underline"
          onClick={() => setShowDeclined(true)}
        >
          Show {declinedCount} declined
        </button>
      ) : null}
    </li>
  );
}

function MyProjectsPage() {
  const queryClient = useQueryClient();
  const fetchProjects = useServerFn(getMyProjectsFn);
  const projects = useQuery({ queryKey: MY_PROJECTS_KEY, queryFn: () => fetchProjects() });
  const [editing, setEditing] = useState<Project | "new" | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: MY_PROJECTS_KEY });
  const list = projects.data ?? [];

  return (
    <CustomerShoppingShell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">My projects</h1>
          <p className="mt-1 text-muted-foreground">
            Post work you need done. Talent send proposals, and you choose who to hire.
          </p>
        </div>
        {editing === null ? (
          <Button onClick={() => setEditing("new")}>Post a project</Button>
        ) : null}
      </div>

      {editing !== null ? (
        <div className="mt-6">
          <ProjectForm
            key={editing === "new" ? "new" : editing.id}
            project={editing === "new" ? null : editing}
            onDone={() => {
              setEditing(null);
              refresh();
            }}
          />
        </div>
      ) : null}

      <section className="mt-8">
        {projects.isLoading ? <Skeleton className="h-40" /> : null}
        {projects.error ? (
          <p className="text-sm text-destructive">
            {readableError(projects.error as Error, "Your projects could not be loaded.")}
          </p>
        ) : null}
        {projects.data && list.length === 0 && editing === null ? (
          <div className="rounded-xl border border-dashed border-border p-6">
            <p className="font-medium">You have not posted a project yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Describe the work and your budget, and talent can send proposals.
            </p>
          </div>
        ) : null}
        <ul className="space-y-4">
          {list.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onEdit={() => setEditing(project)}
              refresh={refresh}
            />
          ))}
        </ul>
      </section>
    </CustomerShoppingShell>
  );
}
