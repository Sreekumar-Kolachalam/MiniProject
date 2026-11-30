"use client";

import { useEffect, useRef, useState } from "react";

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

/**
 * The form also works before the page's script has loaded: a plain submit goes to
 * /assistant?q=..., and the page passes that question in as `initialQuestion`.
 */
export function AssistantChat({ ask = defaultAsk, initialQuestion = "" }: { ask?: Ask; initialQuestion?: string }) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const askedInitial = useRef(false);

  async function send(raw: string) {
    const q = raw.trim();
    if (q.length < 3) return;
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

  useEffect(() => {
    if (initialQuestion && !askedInitial.current) {
      askedInitial.current = true;
      void send(initialQuestion);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ask the URL's question once
  }, [initialQuestion]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!busy) void send(question);
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} method="get" action="/assistant" className="flex gap-2">
        <label htmlFor="college-q" className="sr-only">Your question</label>
        <Input
          id="college-q"
          name="q"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. When do the semester exams start?"
          maxLength={300}
        />
        <Button type="submit" disabled={busy}>{busy ? "Looking…" : "Ask"}</Button>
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
                        {s.unconfirmed && (
                          <span className="mr-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">Unconfirmed</span>
                        )}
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
