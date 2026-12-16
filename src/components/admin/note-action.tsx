import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

// A short required note, then one button per action. The note goes into the
// platform audit log with whatever the admin decided.
export function NoteAction({
  actions,
  onSubmit,
  pending,
}: {
  actions: { label: string; value: string }[];
  onSubmit: (value: string, note: string) => void;
  pending: boolean;
}) {
  const [note, setNote] = useState("");
  return (
    <div className="mt-2 space-y-2">
      <Textarea
        value={note}
        maxLength={500}
        rows={2}
        placeholder="What you checked and decided (goes into the audit log)"
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button
            key={action.value}
            size="sm"
            variant="outline"
            disabled={note.trim().length < 4 || pending}
            onClick={() => onSubmit(action.value, note)}
          >
            {action.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
