"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askCollege, citationLabel, type AssistantAnswer } from "@/lib/assistant";
import { createClient } from "@/lib/supabase/client";

type Ask = (question: string) => Promise<AssistantAnswer>;
type Turn = { question: string; answer?: AssistantAnswer; error?: string };

const defaultAsk: Ask = async (question) => {
  const { data } = await createClient().auth.getSession();
  return askCollege(data.session?.access_token ?? "", question);
};

export function AssistantChat({ ask = defaultAsk }: { ask?: Ask }) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const q = question.trim();
    if (q.length < 3 || busy) return;
    setBusy(true);
    setQuestion("");
    let turn: Turn;
    try {
      turn = { question: q, answer: await ask(q) };
    } catch (e) {
      turn = { question: q, error: e instanceof Error ? e.message : "Something went wrong" };
    }
    setTurns((t) => [turn, ...t]);
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="college-q" className="sr-only">Your question</label>
        <Input
          id="college-q"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. When do the semester exams start?"
          maxLength={300}
        />
        <Button type="submit" disabled={busy || question.trim().length < 3}>{busy ? "Looking…" : "Ask"}</Button>
      </form>
      <ol className="flex flex-col gap-3" aria-label="Answers">
        {turns.map((t, i) => (
          <li key={turns.length - i} className="flex flex-col gap-2 rounded-lg border p-3">
            <p className="text-sm font-medium">{t.question}</p>
            {t.error && <p role="alert" className="text-sm text-destructive">{t.error}</p>}
            {t.answer && (
              <>
                <p className={t.answer.known ? "text-sm" : "text-sm text-muted-foreground"}>{t.answer.answer}</p>
                {t.answer.sources.length > 0 && (
                  <ul aria-label="Sources" className="flex flex-col gap-1 text-xs text-muted-foreground">
                    {t.answer.sources.map((s, j) => (
                      <li key={j}>
                        [{j + 1}]{" "}
                        {s.source_url ? (
                          <a href={s.source_url} target="_blank" rel="noreferrer" className="underline">{citationLabel(s)}</a>
                        ) : (
                          citationLabel(s)
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {t.answer.mode === "ai" && <p className="text-xs text-muted-foreground">Written by AI from the sources above.</p>}
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
