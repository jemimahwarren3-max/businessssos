import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CustomerShoppingShell } from "@/components/storefront/customer-shopping-shell";
import { PROJECT_MONEY_NOTE, projectFacts } from "@/components/talent/request-helpers";
import { ReportButton } from "@/components/talent/talent-requests";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSignedIn } from "@/hooks/use-signed-in";
import { BRAND } from "@/lib/brand";
import { getWorkspace } from "@/lib/business.functions";
import { friendlyDate, readableError } from "@/lib/format";
import {
  PROJECT_STATUS_LABEL,
  PROPOSAL_STATUS_LABEL,
  projectsSearch,
  type ProjectDetail,
} from "@/lib/talent/talent.contract";
import {
  getProjectForViewerFn,
  getPublicProjectFn,
  submitProposalFn,
} from "@/lib/talent/projects.functions";

export const Route = createFileRoute("/projects_/$id")({
  loader: async ({ params }) => {
    try {
      return { project: await getPublicProjectFn({ data: { projectId: params.id } }) };
    } catch (error) {
      console.error("[businessos] project", error);
      return { project: null };
    }
  },
  head: ({ loaderData }) => {
    const project = loaderData?.project;
    const title = project ? `${project.title} | ${BRAND.name}` : `Project | ${BRAND.name}`;
    const description = project
      ? project.description.slice(0, 155)
      : `Projects looking for talent on ${BRAND.name}.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: ProjectPage,
});

function ProposalForm({
  project,
  businessId,
  onSent,
}: {
  project: ProjectDetail;
  businessId: string;
  onSent: () => void;
}) {
  const submit = useServerFn(submitProposalFn);
  const [message, setMessage] = useState("");
  const [price, setPrice] = useState("");
  const [timeline, setTimeline] = useState("");
  const [needsProfile, setNeedsProfile] = useState(false);
  const mutation = useMutation({
    mutationFn: () =>
      submit({
        data: { projectId: project.id, businessId, message, price: price || null, timeline },
      }),
    onSuccess: () => {
      toast.success("Proposal sent. You can follow it in Projects to bid on.");
      setMessage("");
      onSent();
    },
    onError: (error) => {
      const text = readableError(error as Error, "Your proposal was not sent.");
      if (/publish your talent profile/i.test(text)) setNeedsProfile(true);
      toast.error(text);
    },
  });
  const tooShort = message.trim().length < 30;

  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <h2 className="font-semibold">Send a proposal</h2>
      <div className="space-y-1.5">
        <Label htmlFor="proposal-message">How you would do the work</Label>
        <Textarea
          id="proposal-message"
          rows={5}
          maxLength={3000}
          value={message}
          placeholder="Your approach, similar work you have done, and what you need from them."
          onChange={(event) => setMessage(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">At least 30 characters.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="proposal-price">Your price in {project.currency} (optional)</Label>
          <Input
            id="proposal-price"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="proposal-timeline">Timeline (optional)</Label>
          <Input
            id="proposal-timeline"
            maxLength={200}
            value={timeline}
            placeholder="For example two weeks"
            onChange={(event) => setTimeline(event.target.value)}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{PROJECT_MONEY_NOTE}</p>
      {needsProfile ? (
        <p className="text-sm">
          <Link to="/profile" className="underline">
            Finish and publish your talent profile
          </Link>{" "}
          first, then come back to send this.
        </p>
      ) : null}
      <Button disabled={tooShort || mutation.isPending} onClick={() => mutation.mutate()}>
        {mutation.isPending ? "Sending" : "Send proposal"}
      </Button>
    </div>
  );
}

function ViewerPanel({ project }: { project: ProjectDetail }) {
  const signedIn = useSignedIn();
  const queryClient = useQueryClient();
  const fetchViewer = useServerFn(getProjectForViewerFn);
  const fetchWorkspace = useServerFn(getWorkspace);
  const viewer = useQuery({
    queryKey: ["project-viewer", project.id],
    queryFn: () => fetchViewer({ data: { projectId: project.id } }),
    enabled: signedIn === true,
    retry: false,
  });
  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace(),
    enabled: signedIn === true,
    retry: false,
    staleTime: 300_000,
  });

  if (signedIn === false) {
    return (
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm">Sign in with your talent account to send a proposal.</p>
        <Button asChild className="mt-3">
          <Link to="/auth" search={{ mode: "signin", redirect: `/projects/${project.id}` }}>
            Sign in
          </Link>
        </Button>
      </div>
    );
  }
  if (signedIn === undefined || viewer.isLoading || workspace.isLoading) return null;

  const view = viewer.data ?? project;
  if (view.is_owner) {
    return (
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm">This is your project.</p>
        <Button asChild className="mt-3" variant="outline">
          <Link to="/my-projects">See proposals</Link>
        </Button>
      </div>
    );
  }
  const business = workspace.data?.business ?? null;
  const mine = business
    ? view.my_proposals.find((proposal) => proposal.business_id === business.id)
    : undefined;

  if (mine && mine.status !== "withdrawn") {
    return (
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm">
          You sent a proposal. Status: {PROPOSAL_STATUS_LABEL[mine.status]}.
        </p>
        <Button asChild className="mt-3" variant="outline">
          <Link to="/proposals">Open Projects to bid on</Link>
        </Button>
      </div>
    );
  }
  if (!view.accepting) {
    return (
      <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
        This project is not taking proposals.
      </p>
    );
  }
  if (!business) {
    return (
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm">Create a talent profile to send proposals.</p>
        <Button asChild className="mt-3">
          <Link to="/signup">Create your profile</Link>
        </Button>
      </div>
    );
  }
  return (
    <ProposalForm
      project={view}
      businessId={business.id}
      onSent={() =>
        void queryClient.invalidateQueries({ queryKey: ["project-viewer", project.id] })
      }
    />
  );
}

function ProjectPage() {
  const { project } = Route.useLoaderData();

  if (!project) {
    return (
      <CustomerShoppingShell>
        <h1 className="text-2xl font-bold">This project is not available</h1>
        <p className="mt-2 text-muted-foreground">
          The link may be wrong, or the project was taken down.
        </p>
        <Button asChild className="mt-4">
          <Link to="/projects" search={projectsSearch()}>
            See open projects
          </Link>
        </Button>
      </CustomerShoppingShell>
    );
  }

  return (
    <CustomerShoppingShell>
      <Link to="/projects" search={projectsSearch()} className="text-sm underline">
        All projects
      </Link>
      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <article>
          <h1 className="text-2xl font-bold">{project.title}</h1>
          <p className="mt-1 text-muted-foreground">
            {project.organisation_name || "Private client"} · Posted{" "}
            {friendlyDate(project.created_at)} · {PROJECT_STATUS_LABEL[project.status]}
          </p>
          <p className="mt-3 text-sm">{projectFacts(project).join(" · ")}</p>
          {project.starts_on ? <p className="mt-1 text-sm">Starts {project.starts_on}</p> : null}
          <p className="mt-1 text-sm text-muted-foreground">
            {project.proposal_count} {project.proposal_count === 1 ? "proposal" : "proposals"} so
            far
          </p>
          <div className="mt-6 whitespace-pre-line">{project.description}</div>
          <div className="mt-8">
            <ReportButton
              targetKind="project"
              targetId={project.id}
              label="Report this project"
              redirectPath={`/projects/${project.id}`}
            />
          </div>
        </article>
        <aside>
          <ViewerPanel project={project} />
        </aside>
      </div>
    </CustomerShoppingShell>
  );
}
