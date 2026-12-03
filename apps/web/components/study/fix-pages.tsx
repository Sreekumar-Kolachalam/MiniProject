"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { pageRanges, parsePages } from "@/lib/plan-notes";
import { createClient } from "@/lib/supabase/client";

type SaveFix = (noteId: string, topicId: string, pages: number[] | null) => Promise<boolean>;

const defaultSave: SaveFix = async (noteId, topicId, pages) => {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return false;
  const { error } = pages
    ? await supabase.from("plan_note_fixes").upsert({ user_id: data.user.id, note_id: noteId, topic_id: topicId, pages }, { onConflict: "user_id,note_id,topic_id" })
    : await supabase.from("plan_note_fixes").delete().eq("user_id", data.user.id).eq("note_id", noteId).eq("topic_id", topicId);
  return !error;
};

/** "Wrong pages? Fix them" (#22): the student's own page list for a topic; only they see it. */
export function FixPages({
  noteId,
  topicId,
  current,
  pageCount,
  fixed,
  save = defaultSave,
}: {
  noteId: string;
  topicId: string;
  current: number[];
  pageCount: number | null;
  fixed: boolean;
  save?: SaveFix;
}) {
  const router = useRouter();
  const [value, setValue] = useState(current.length ? pageRanges(current).replaceAll("–", "-") : "");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(pages: number[] | null) {
    setBusy(true);
    const ok = await save(noteId, topicId, pages);
    setBusy(false);
    if (!ok) return setMessage("Couldn't save. Try again.");
    setMessage(null);
    router.refresh();
  }

  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">{current.length ? "Wrong pages? Fix them" : "Know the pages? Add them"}</summary>
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const pages = parsePages(value, pageCount);
          if (typeof pages === "string") return setMessage(pages);
          void run(pages);
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium">Pages for this topic</span>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. 12-15, 18"
            className="h-9 w-44 rounded-lg border border-input bg-background px-3 text-sm"
            aria-invalid={message ? true : undefined}
          />
        </label>
        <Button type="submit" size="sm" disabled={busy}>Save pages</Button>
        {fixed && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void run(null)}>Use the automatic pages</Button>}
      </form>
      {message && <p role="alert" className="mt-1 text-xs text-destructive">{message}</p>}
    </details>
  );
}
