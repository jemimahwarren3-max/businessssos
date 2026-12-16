import { Link } from "@tanstack/react-router";
import { friendlyDateTime } from "@/lib/format";
import { SUBJECT_KIND_LABEL, type ConversationSummary } from "@/lib/talent/talent.contract";

export function ConversationList({
  items,
  empty,
}: {
  items: ConversationSummary[];
  empty: string;
}) {
  if (items.length === 0) {
    return <p className="mt-2 text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            to="/conversation/$id"
            params={{ id: item.id }}
            className="flex items-start gap-3 p-4 hover:bg-muted/40"
          >
            <span
              aria-hidden
              className={`mt-2 h-2 w-2 shrink-0 rounded-full ${item.unread ? "bg-primary" : "bg-transparent"}`}
            />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className={item.unread ? "font-semibold" : "font-medium"}>
                  {item.other_name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {friendlyDateTime(item.last_message_at)}
                </span>
              </span>
              <span className="block text-xs text-muted-foreground">
                {SUBJECT_KIND_LABEL[item.subject_kind]}: {item.subject_label}
                {item.closed ? " · Closed" : ""}
                {item.unread ? " · New message" : ""}
              </span>
              {item.last_message ? (
                <span className="mt-1 block truncate text-sm">{item.last_message}</span>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
