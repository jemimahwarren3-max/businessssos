import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AdminShell } from "@/components/admin/admin-shell";
import { NoteAction } from "@/components/admin/note-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { friendlyDate, readableError } from "@/lib/format";
import { REPORT_REASON_LABEL } from "@/lib/talent/talent.contract";
import {
  getAdminContentReportsFn,
  getAdminTalentReviewsFn,
  resolveContentReportFn,
  setOpportunityHiddenFn,
  setProjectHiddenFn,
  setTalentReviewStatusFn,
} from "@/lib/talent/talent-admin.functions";

export const Route = createFileRoute("/admin/reports")({
  component: AdminReportsPage,
});

type ReportStatus = "open" | "resolved" | "dismissed";

const TARGET_LABEL: Record<
  "profile" | "conversation" | "project" | "organisation" | "opportunity",
  string
> = {
  profile: "Profile",
  conversation: "Conversation",
  project: "Project",
  organisation: "Organisation",
  opportunity: "Opportunity",
};

function AdminReportsPage() {
  const queryClient = useQueryClient();
  const fetchReports = useServerFn(getAdminContentReportsFn);
  const fetchReviews = useServerFn(getAdminTalentReviewsFn);
  const resolve = useServerFn(resolveContentReportFn);
  const setReview = useServerFn(setTalentReviewStatusFn);
  const setProjectHidden = useServerFn(setProjectHiddenFn);
  const setOpportunityHidden = useServerFn(setOpportunityHiddenFn);
  const [status, setStatus] = useState<ReportStatus>("open");

  const reports = useQuery({
    queryKey: ["admin-reports", status],
    queryFn: () => fetchReports({ data: { status } }),
  });
  const reviews = useQuery({ queryKey: ["admin-reviews"], queryFn: () => fetchReviews() });

  const resolveMutation = useMutation({
    mutationFn: (input: { reportId: string; status: ReportStatus; note: string }) =>
      resolve({ data: input }),
    onSuccess: () => {
      toast.success("Report updated.");
      void queryClient.invalidateQueries({ queryKey: ["admin-reports"] });
    },
    onError: (error) => toast.error(readableError(error as Error, "Report not updated.")),
  });
  const hideProjectMutation = useMutation({
    mutationFn: async (input: { reportId: string; projectId: string; note: string }) => {
      await setProjectHidden({
        data: { projectId: input.projectId, hidden: true, note: input.note },
      });
      await resolve({ data: { reportId: input.reportId, status: "resolved", note: input.note } });
    },
    onSuccess: () => {
      toast.success("Project hidden and report marked acted on.");
      void queryClient.invalidateQueries({ queryKey: ["admin-reports"] });
    },
    onError: (error) => toast.error(readableError(error as Error, "Project not hidden.")),
  });
  const hideOpportunityMutation = useMutation({
    mutationFn: async (input: { reportId: string; opportunityId: string; note: string }) => {
      await setOpportunityHidden({
        data: { opportunityId: input.opportunityId, hidden: true, note: input.note },
      });
      await resolve({ data: { reportId: input.reportId, status: "resolved", note: input.note } });
    },
    onSuccess: () => {
      toast.success("Opportunity hidden and report marked acted on.");
      void queryClient.invalidateQueries({ queryKey: ["admin-reports"] });
    },
    onError: (error) => toast.error(readableError(error as Error, "Opportunity not hidden.")),
  });
  const reviewMutation = useMutation({
    mutationFn: (input: { reviewId: string; status: "published" | "hidden"; note: string }) =>
      setReview({ data: input }),
    onSuccess: () => {
      toast.success("Review updated.");
      void queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
    },
    onError: (error) => toast.error(readableError(error as Error, "Review not updated.")),
  });

  return (
    <AdminShell title="Reports and reviews">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">Reports</h2>
          {(["open", "resolved", "dismissed"] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={status === value ? "default" : "outline"}
              onClick={() => setStatus(value)}
            >
              {value === "open" ? "Open" : value === "resolved" ? "Acted on" : "Dismissed"}
            </Button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Message contents stay private. Look at what was reported, then remove badges, hide
          reviews, hide the project or opportunity, or remove an organisation's check when a report
          is upheld.
        </p>
        {reports.isLoading ? <Skeleton className="h-40" /> : null}
        {reports.error ? (
          <p className="text-sm text-destructive">
            {readableError(reports.error as Error, "Reports could not be loaded.")}
          </p>
        ) : null}
        {reports.data && reports.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing here.</p>
        ) : null}
        <ul className="space-y-3">
          {(reports.data ?? []).map((report) => (
            <li key={report.id} className="rounded-xl border border-border p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{TARGET_LABEL[report.target_kind]}</Badge>
                <span className="font-medium">{REPORT_REASON_LABEL[report.reason]}</span>
                <span className="text-muted-foreground">
                  {report.business_name ?? "Unknown"} · {friendlyDate(report.created_at)}
                </span>
                {report.target_kind === "project" ? (
                  <Link
                    to="/projects/$id"
                    params={{ id: report.target_id }}
                    className="underline"
                    target="_blank"
                  >
                    View project
                  </Link>
                ) : null}
                {report.target_kind === "opportunity" ? (
                  <Link
                    to="/opportunities/$id"
                    params={{ id: report.target_id }}
                    className="underline"
                    target="_blank"
                  >
                    View opportunity
                  </Link>
                ) : null}
                {report.target_kind === "organisation" ? (
                  <Link to="/admin/organisations" className="underline">
                    Check organisations
                  </Link>
                ) : null}
                {(report.target_kind === "profile" || report.target_kind === "conversation") &&
                report.talent_slug ? (
                  <Link
                    to="/talent/$slug"
                    params={{ slug: report.talent_slug }}
                    className="underline"
                    target="_blank"
                  >
                    View profile
                  </Link>
                ) : null}
              </div>
              {report.detail ? <p className="mt-2 whitespace-pre-line">{report.detail}</p> : null}
              {report.admin_note ? (
                <p className="mt-2 text-muted-foreground">Note: {report.admin_note}</p>
              ) : null}
              <NoteAction
                pending={
                  resolveMutation.isPending ||
                  hideProjectMutation.isPending ||
                  hideOpportunityMutation.isPending
                }
                actions={
                  report.status === "open"
                    ? [
                        ...(report.target_kind === "project"
                          ? [{ label: "Hide project", value: "hide_project" }]
                          : []),
                        ...(report.target_kind === "opportunity"
                          ? [{ label: "Hide opportunity", value: "hide_opportunity" }]
                          : []),
                        { label: "Mark acted on", value: "resolved" },
                        { label: "Dismiss", value: "dismissed" },
                      ]
                    : [{ label: "Reopen", value: "open" }]
                }
                onSubmit={(value, note) =>
                  value === "hide_project"
                    ? hideProjectMutation.mutate({
                        reportId: report.id,
                        projectId: report.target_id,
                        note,
                      })
                    : value === "hide_opportunity"
                      ? hideOpportunityMutation.mutate({
                          reportId: report.id,
                          opportunityId: report.target_id,
                          note,
                        })
                      : resolveMutation.mutate({
                          reportId: report.id,
                          status: value as ReportStatus,
                          note,
                        })
                }
              />
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="text-lg font-semibold">Recent reviews</h2>
        {reviews.isLoading ? <Skeleton className="h-40" /> : null}
        {reviews.error ? (
          <p className="text-sm text-destructive">
            {readableError(reviews.error as Error, "Reviews could not be loaded.")}
          </p>
        ) : null}
        {reviews.data && reviews.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No reviews yet.</p>
        ) : null}
        <ul className="space-y-3">
          {(reviews.data ?? []).map((review) => (
            <li key={review.id} className="rounded-xl border border-border p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span>{"★".repeat(review.rating)}</span>
                <span className="font-medium">{review.display_name}</span>
                <span className="text-muted-foreground">
                  for {review.talent_name} · {friendlyDate(review.created_at)}
                </span>
                {review.status === "hidden" ? <Badge variant="outline">Hidden</Badge> : null}
              </div>
              <p className="mt-2 whitespace-pre-line">{review.body}</p>
              <NoteAction
                pending={reviewMutation.isPending}
                actions={[
                  review.status === "hidden"
                    ? { label: "Show again", value: "published" }
                    : { label: "Hide review", value: "hidden" },
                ]}
                onSubmit={(value, note) =>
                  reviewMutation.mutate({
                    reviewId: review.id,
                    status: value as "published" | "hidden",
                    note,
                  })
                }
              />
            </li>
          ))}
        </ul>
      </section>
    </AdminShell>
  );
}
