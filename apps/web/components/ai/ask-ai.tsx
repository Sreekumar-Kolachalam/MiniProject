"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { askAi, sourceLabel, type AiAnswer, type AiFeature } from "@/lib/ai-features";
import { createClient } from "@/lib/supabase/client";

type Ask = (feature: AiFeature) => Promise<AiAnswer>;

const defaultAsk: Ask = async (feature) => {
  const { data } = await createClient().auth.getSession();
  return askAi(data.session?.access_token ?? "", feature);
};

/**
 * An opt-in AI helper. Rendered only for students who turned AI features on; the
 * deterministic content around it stays the same either way.
 */
export function AskAi({ feature, label, ask = defaultAsk }: { feature: AiFeature; label: string; ask?: Ask }) {
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setState("loading");
    setError(null);
    try {
      setAnswer(await ask(feature));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
    setState("done");
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed p-3">
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={run} disabled={state === "loading"}>
          {state === "loading" ? "Thinking…" : label}
        </Button>
        <span className="text-xs text-muted-foreground">AI · can be wrong, check your notes</span>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {answer && !answer.available && <p className="text-sm text-muted-foreground">{answer.reason}</p>}
      {answer?.available && (
        <div className="flex flex-col gap-2 text-sm">
          <p className="whitespace-pre-line">{answer.text}</p>
          {answer.sources.length > 0 && (
            <ul aria-label="Sources" className="text-xs text-muted-foreground">
              {answer.sources.map((s, i) => <li key={i}>{sourceLabel(s, i)}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
