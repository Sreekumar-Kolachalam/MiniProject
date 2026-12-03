"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { readNotePages } from "@/lib/ai";
import { statusLine, type PlanNote, type PlanNoteOption } from "@/lib/plan-notes";
import { createClient } from "@/lib/supabase/client";

type Save = (subjectId: string, noteId: string | null) => Promise<string | null>;

/** Saves the choice (RLS checks the note is readable, a PDF and of this subject). */
const defaultSave: Save = async (subjectId, noteId) => {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return "Sign in again to save.";
  const { error } = noteId
    ? await supabase.from("plan_notes").upsert({ user_id: data.user.id, subject_id: subjectId, note_id: noteId }, { onConflict: "user_id,subject_id" })
    : await supabase.from("plan_notes").delete().eq("user_id", data.user.id).eq("subject_id", subjectId);
  return error ? "Couldn't save. Try again." : null;
};

type Read = (noteId: string) => Promise<void>;

/** Asks the AI service to read the PDF; errors are fine, the status line keeps saying so. */
const defaultRead: Read = async (noteId) => {
  const { data } = await createClient().auth.getSession();
  await readNotePages(data.session?.access_token ?? "", noteId).catch(() => undefined);
};

const field = "h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm";

function optionLabel(o: PlanNoteOption): string {
  return `${o.title}${o.byTeacher ? " · By teacher" : o.mine ? " · yours" : ""}`;
}

/** "Your notes for this plan" (#22): pick one PDF; the plan then points to its pages. */
export function PlanNotesPicker({
  subjectId,
  choice,
  options,
  save = defaultSave,
  read = defaultRead,
}: {
  subjectId: string;
  choice: PlanNote | null;
  options: PlanNoteOption[];
  save?: Save;
  read?: Read;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState(choice?.noteId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = choice && (choice.status === "none" || choice.status === "queued") ? choice.noteId : null;
  const started = useRef(new Set<string>());
  const startReading = useCallback(
    async (noteId: string) => {
      if (started.current.has(noteId)) return; // once per PDF while this page is open
      started.current.add(noteId);
      await read(noteId);
    },
    [read],
  );

  // A chosen PDF that nobody has started reading yet (no background worker): start it now.
  useEffect(() => {
    if (waiting) void startReading(waiting);
  }, [waiting, startReading]);

  async function run(noteId: string | null) {
    setBusy(true);
    setError(null);
    const problem = await save(subjectId, noteId);
    setBusy(false);
    if (problem) return setError(problem);
    if (!noteId) setPicked("");
    else await startReading(noteId);
    router.refresh();
  }

  return (
    <section aria-labelledby="plan-notes-title" className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div>
        <h2 id="plan-notes-title" className="flex items-center gap-2 font-semibold">
          <FileText className="size-4" aria-hidden /> Your notes for this plan
        </h2>
        <p className="text-sm text-muted-foreground">
          Pick a notes PDF and each topic in your plan shows the pages to read, and each past question the page that answers it.
        </p>
      </div>
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No PDF notes for this subject yet. <Link href={`/subjects/${subjectId}/notes?tab=share`} className="underline">Upload yours</Link>, or ask your teacher to.
        </p>
      ) : (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (picked) void run(picked);
          }}
        >
          <label htmlFor="plan-note" className="sr-only">Notes PDF</label>
          <select id="plan-note" value={picked} onChange={(e) => setPicked(e.target.value)} className={field}>
            <option value="">Choose a notes PDF…</option>
            {options.map((o) => <option key={o.id} value={o.id}>{optionLabel(o)}</option>)}
          </select>
          <Button type="submit" disabled={busy || !picked || picked === choice?.noteId}>{busy ? "Saving…" : "Use these notes"}</Button>
          {choice && (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void run(null)}>Stop using</Button>
          )}
        </form>
      )}
      {choice && <p role="status" className="text-sm">{choice.title}: {statusLine(choice)}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
