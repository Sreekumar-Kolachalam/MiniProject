"use client";

import { useState } from "react";

import { TeacherBadge } from "@/components/teacher-badge";
import { Button } from "@/components/ui/button";
import { nextVote, REPORT_REASONS, scoreAfter, type NoteCard } from "@/lib/notes";
import { pageHref } from "@/lib/plan-notes";
import { createClient } from "@/lib/supabase/client";

type Actions = {
  vote: (noteId: string, value: 1 | -1 | null) => Promise<boolean>;
  report: (noteId: string, reason: string) => Promise<boolean>;
  open: (filePath: string) => Promise<string | null>;
};

const defaultActions: Actions = {
  async vote(noteId, value) {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return false;
    if (value === null) {
      const { error } = await supabase.from("votes").delete().match({ target_type: "note", target_id: noteId, user_id: data.user.id });
      return !error;
    }
    const { error } = await supabase
      .from("votes")
      .upsert({ user_id: data.user.id, target_type: "note", target_id: noteId, value }, { onConflict: "user_id,target_type,target_id" });
    return !error;
  },
  async report(noteId, reason) {
    const { error } = await createClient().from("flags").insert({ target_type: "note", target_id: noteId, reason });
    return !error || error.code === "23505"; // already reported by you counts as done
  },
  async open(filePath) {
    const { data } = await createClient().storage.from("notes").createSignedUrl(filePath, 300);
    return data?.signedUrl ?? null;
  },
};

export function NotesList({ notes: initial, actions = defaultActions }: { notes: NoteCard[]; actions?: Actions }) {
  const [notes, setNotes] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);

  async function vote(note: NoteCard, clicked: 1 | -1) {
    const after = nextVote(note.my_vote, clicked);
    const update = (n: NoteCard, v: number | null, s: number) => (n.id === note.id ? { ...n, my_vote: v, score: s } : n);
    setNotes((all) => all.map((n) => update(n, after, scoreAfter(note.score, note.my_vote, after))));
    if (!(await actions.vote(note.id, after))) {
      setNotes((all) => all.map((n) => update(n, note.my_vote, note.score)));
      setMessage("Couldn't save your vote.");
    }
  }

  async function report(note: NoteCard, reason: string) {
    setMessage((await actions.report(note.id, reason)) ? "Thanks, an admin will check it." : "Couldn't send the report.");
  }

  async function open(note: NoteCard) {
    const url = await actions.open(note.file_path);
    if (url) window.open(note.topic_page ? pageHref(url, note.topic_page) : url, "_blank", "noopener");
    else setMessage("Couldn't open that file.");
  }

  if (notes.length === 0) {
    return <p className="text-sm text-muted-foreground">No notes for this topic yet. Be the first to share yours.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
      <ul className="flex flex-col gap-2">
        {notes.map((n) => (
          <li key={n.id} className="flex gap-3 rounded-lg border p-3">
            {n.by_teacher ? null : <div className="flex flex-col items-center gap-0.5" aria-label={`Score ${n.score}`}>
              <Button type="button" size="icon-sm" variant={n.my_vote === 1 ? "default" : "ghost"} disabled={n.is_mine} aria-pressed={n.my_vote === 1} aria-label={`Upvote ${n.title}`} onClick={() => vote(n, 1)}>▲</Button>
              <span className="text-sm tabular-nums">{n.score}</span>
              <Button type="button" size="icon-sm" variant={n.my_vote === -1 ? "default" : "ghost"} disabled={n.is_mine} aria-pressed={n.my_vote === -1} aria-label={`Downvote ${n.title}`} onClick={() => vote(n, -1)}>▼</Button>
            </div>}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <button type="button" className="text-left text-sm font-medium underline-offset-2 hover:underline" onClick={() => open(n)}>
                {n.title}
              </button>
              {n.by_teacher && <TeacherBadge className="self-start" />}
              {n.topic_page ? <span className="text-xs text-muted-foreground">Opens at page {n.topic_page}, where this topic starts</span> : null}
              {n.covers === "topic" && n.topic_name && <span className="text-xs text-muted-foreground">Topic: {n.topic_name}</span>}
              {(n.covers === "module" || n.covers === "subject") && (
                <span className="self-start rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium">
                  {n.covers === "module" ? "Whole module" : "Whole subject"}
                </span>
              )}
              <p className="text-xs text-muted-foreground">
                {n.is_mine ? "You" : n.contributor} · reputation {n.contributor_reputation}
                {n.visibility === "private" && " · private"}
              </p>
              {!n.is_mine && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">Report</summary>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {REPORT_REASONS.map((r) => (
                      <Button key={r} type="button" size="xs" variant="outline" onClick={() => report(n, r)}>{r}</Button>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
