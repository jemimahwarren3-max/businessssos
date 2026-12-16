import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { friendlyDate, readableError } from "@/lib/format";
import {
  VERIFICATION_KINDS,
  VERIFICATION_LABEL,
  type AdminTalentRow,
} from "@/lib/talent/talent.contract";
import {
  getAdminTalentProfilesFn,
  setTalentVerificationFn,
} from "@/lib/talent/talent-admin.functions";

export const Route = createFileRoute("/admin/talent")({
  component: AdminTalentPage,
});

function AdminTalentPage() {
  const fetchList = useServerFn(getAdminTalentProfilesFn);
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["admin-talent", applied],
    queryFn: () => fetchList({ data: { search: applied } }),
  });

  return (
    <AdminShell title="Talent profiles">
      <p className="text-sm text-muted-foreground">
        Give a badge only after you have checked the evidence yourself. Every change needs a note
        and goes into the audit log.
      </p>
      <form
        className="flex max-w-md gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(search.trim());
        }}
      >
        <Input
          value={search}
          maxLength={80}
          placeholder="Name or profile link"
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      {list.isLoading ? <Skeleton className="h-64" /> : null}
      {list.error ? (
        <p className="text-sm text-destructive">
          {readableError(list.error, "Could not load talent profiles.")}
        </p>
      ) : null}
      {list.data && list.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">No talent profiles yet.</p>
      ) : null}
      <ul className="space-y-3">
        {(list.data ?? []).map((row) => (
          <li key={row.business_id} className="surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium">{row.display_name || row.slug}</p>
                <p className="text-xs text-muted-foreground">
                  {[row.headline, row.city].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.is_published ? "Public" : "Draft"} · {row.portfolio_count} work items ·
                  updated {friendlyDate(row.updated_at)}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {row.verifications.map((kind) => (
                    <Badge key={kind} variant="secondary">
                      {VERIFICATION_LABEL[kind]}
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                {row.is_published ? (
                  <Button asChild size="sm" variant="ghost">
                    <Link to="/talent/$slug" params={{ slug: row.slug }} target="_blank">
                      View
                    </Link>
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setOpen(open === row.business_id ? null : row.business_id)}
                >
                  {open === row.business_id ? "Close" : "Badges"}
                </Button>
              </div>
            </div>
            {open === row.business_id ? <VerificationEditor row={row} /> : null}
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}

function VerificationEditor({ row }: { row: AdminTalentRow }) {
  const queryClient = useQueryClient();
  const save = useServerFn(setTalentVerificationFn);
  const [note, setNote] = useState("");
  const mutation = useMutation({
    mutationFn: (input: { kind: AdminTalentRow["verifications"][number]; verified: boolean }) =>
      save({ data: { businessId: row.business_id, note, ...input } }),
    onSuccess: () => {
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["admin-talent"] });
    },
  });
  const noteReady = note.trim().length >= 4;

  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      <Textarea
        value={note}
        maxLength={500}
        placeholder="What did you check? For example: saw national ID in person on 16 Dec."
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {VERIFICATION_KINDS.map((kind) => {
          const active = row.verifications.includes(kind);
          return (
            <Button
              key={kind}
              size="sm"
              variant={active ? "secondary" : "outline"}
              disabled={!noteReady || mutation.isPending}
              onClick={() => mutation.mutate({ kind, verified: !active })}
            >
              {active ? `Remove ${VERIFICATION_LABEL[kind]}` : `Give ${VERIFICATION_LABEL[kind]}`}
            </Button>
          );
        })}
      </div>
      {mutation.error ? (
        <p className="text-sm text-destructive">
          {readableError(mutation.error, "Could not save that badge.")}
        </p>
      ) : null}
    </div>
  );
}
