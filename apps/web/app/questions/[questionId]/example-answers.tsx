"use client";

import { useState } from "react";

import { TeacherBadge } from "@/components/teacher-badge";
import { Button } from "@/components/ui/button";
import { nextVote, scoreAfter } from "@/lib/notes";
import { createClient } from "@/lib/supabase/client";

export type ExampleAnswer = { id: string; body: string; upvotes: number; author: string; my_vote: number | null; is_mine: boolean; by_teacher?: boolean };

type Actions = {
  vote: (answerId: string, value: 1 | -1 | null) => Promise<boolean>;
  add: (body: string) => Promise<ExampleAnswer | null>;
};

export function ExampleAnswers({
  questionId,
  initial,
  canAdd,
  actions,
}: { questionId: string; initial: ExampleAnswer[]; canAdd: boolean; actions?: Actions }) {
  const [answers, setAnswers] = useState(initial);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const defaults: Actions = {
    async vote(answerId, value) {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) return false;
      if (value === null) {
        return !(await supabase.from("votes").delete().match({ target_type: "answer", target_id: answerId, user_id: data.user.id })).error;
      }
      return !(await supabase.from("votes").upsert(
        { user_id: data.user.id, target_type: "answer", target_id: answerId, value },
        { onConflict: "user_id,target_type,target_id" },
      )).error;
    },
    async add(body) {
      const supabase = createClient();
      const { data: user } = await supabase.auth.getUser();
      const { data, error: e } = await supabase
        .from("example_answers")
        .insert({ question_id: questionId, body, author_id: user.user?.id })
        .select("id, body, upvotes")
        .single();
      return e || !data ? null : { ...data, author: "You", my_vote: null, is_mine: true };
    },
  };
  const act = actions ?? defaults;

  async function vote(a: ExampleAnswer, clicked: 1 | -1) {
    const after = nextVote(a.my_vote, clicked);
    setAnswers((all) => all.map((x) => (x.id === a.id ? { ...x, my_vote: after, upvotes: scoreAfter(a.upvotes, a.my_vote, after) } : x)));
    if (!(await act.vote(a.id, after))) {
      setAnswers((all) => all.map((x) => (x.id === a.id ? a : x)));
      setError("Couldn't save your vote.");
    }
  }

  async function add() {
    if (draft.trim().length < 20) return setError("Write at least 20 characters.");
    const created = await act.add(draft.trim());
    if (!created) return setError("Couldn't add the answer.");
    setAnswers((all) => [...all, created]);
    setDraft("");
    setError(null);
  }

  return (
    <section aria-label="Example answers" className="flex flex-col gap-2">
      <h2 className="font-semibold">Example answers</h2>
      {answers.length === 0 && <p className="text-sm text-muted-foreground">No example answers yet.</p>}
      <ul className="flex flex-col gap-2">
        {[...answers].sort((a, b) => Number(Boolean(b.by_teacher)) - Number(Boolean(a.by_teacher)) || b.upvotes - a.upvotes).map((a) => (
          <li key={a.id} className="flex gap-3 rounded-lg border p-3 text-sm">
            <div className="flex flex-col items-center" aria-label={`Score ${a.upvotes}`}>
              <Button type="button" size="icon-sm" variant={a.my_vote === 1 ? "default" : "ghost"} disabled={a.is_mine} aria-label="Upvote answer" onClick={() => vote(a, 1)}>▲</Button>
              <span className="tabular-nums">{a.upvotes}</span>
              <Button type="button" size="icon-sm" variant={a.my_vote === -1 ? "default" : "ghost"} disabled={a.is_mine} aria-label="Downvote answer" onClick={() => vote(a, -1)}>▼</Button>
            </div>
            <div className="flex-1 whitespace-pre-wrap">
              {a.body}
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">by {a.author}{a.by_teacher && <TeacherBadge />}</p>
            </div>
          </li>
        ))}
      </ul>
      {canAdd && (
        <div className="flex flex-col gap-2 rounded-lg border p-3">
          <label htmlFor="answer" className="text-sm font-medium">Add an example answer (reps and faculty)</label>
          <textarea id="answer" rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} className="rounded-lg border border-input bg-background p-2 text-sm" />
          <Button type="button" className="w-fit" onClick={add}>Add answer</Button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
