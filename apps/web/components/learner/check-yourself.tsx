"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { percent, SELF_MARKS, sendQuickCheck, type TopicProgress } from "@/lib/learner";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Save = (body: { topic_id: string; score: number; out_of: number }) => Promise<TopicProgress>;

const defaultSave: Save = async (body) => {
  const { data } = await createClient().auth.getSession();
  return sendQuickCheck(data.session?.access_token ?? "", body);
};

export type CheckQuestion = { id: string; text: string; marks: number | null };

/**
 * A quick check without AI (change request #13): try the most likely past questions in your head
 * or on paper, then mark yourself. The score updates your mastery, and with it your plan.
 */
export function CheckYourself({ topicId, questions, save = defaultSave }: { topicId: string; questions: CheckQuestion[]; save?: Save }) {
  const [marks, setMarks] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TopicProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answered = questions.filter((q) => q.id in marks).length;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const score = Object.values(marks).reduce((a, b) => a + b, 0);
      setResult(await save({ topic_id: topicId, score, out_of: questions.length * 2 }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!questions.length) return null;
  return (
    <section aria-labelledby="check-title" className="flex flex-col gap-3 rounded-xl border p-4">
      <div>
        <h2 id="check-title" className="text-lg font-semibold">Check yourself</h2>
        <p className="text-sm text-muted-foreground">Try each question on paper (or in your head), then be honest with yourself. Your plan adjusts to the result.</p>
      </div>
      <ol className="flex flex-col gap-3">
        {questions.map((q, i) => (
          <li key={q.id} className="flex flex-col gap-2">
            <p className="text-sm font-medium">{i + 1}. {q.text}{q.marks ? <span className="text-muted-foreground"> ({q.marks} marks)</span> : null}</p>
            <div role="radiogroup" aria-label={`How did question ${i + 1} go?`} className="flex flex-wrap gap-2">
              {SELF_MARKS.map((m) => (
                <button
                  key={m.label}
                  type="button"
                  role="radio"
                  aria-checked={marks[q.id] === m.points}
                  onClick={() => setMarks({ ...marks, [q.id]: m.points })}
                  className={cn(
                    "min-h-9 rounded-full border px-3 text-sm",
                    marks[q.id] === m.points ? "border-foreground bg-foreground text-background" : "hover:bg-muted",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={submit} disabled={busy || answered < questions.length}>
          {busy ? "Saving…" : "Save my check"}
        </Button>
        {answered < questions.length && <span className="text-xs text-muted-foreground">Mark all {questions.length} to save.</span>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && (
        <p role="status" className="text-sm">
          Saved. This topic is now <strong>{result.level_label.toLowerCase()}</strong> ({percent(result.mastery)}). Your plan will use it.
        </p>
      )}
    </section>
  );
}
