"use client";

import { MessageCircle, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { explainQuestion, type TutorReply } from "@/lib/tutor";

import { TutorText } from "./tutor-text";

type Explain = (questionId: string) => Promise<TutorReply>;

const defaultExplain: Explain = async (questionId) => {
  const { data } = await createClient().auth.getSession();
  return explainQuestion(data.session?.access_token ?? "", questionId);
};

/**
 * One click on an important question (change request #14): an exam answer sized to the marks,
 * an explanation at the student's level and a check question; then continue in the tutor chat.
 */
export function ExplainQuestion({ questionId, explain = defaultExplain }: { questionId: string; explain?: Explain }) {
  const [state, setState] = useState<"idle" | "loading" | "open" | "closed">("idle");
  const [reply, setReply] = useState<TutorReply | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (reply) return setState(state === "open" ? "closed" : "open");
    setState("loading");
    setError(null);
    try {
      setReply(await explain(questionId));
      setState("open");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setState("idle");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={run} disabled={state === "loading"}>
          <Sparkles className="size-4" aria-hidden />
          {state === "loading" ? "Writing your answer…" : state === "open" ? "Hide AI answer" : "Answer & explain with AI"}
        </Button>
        {reply?.available && reply.chat_id && (
          <Link href={`/tutor?chat=${reply.chat_id}`} className="inline-flex items-center gap-1.5 text-sm underline">
            <MessageCircle className="size-4" aria-hidden /> Continue in chat
          </Link>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {state === "open" && reply && !reply.available && (
        <p className="text-sm text-muted-foreground">
          {reply.reason} <Link href="/settings" className="underline">AI settings</Link>
        </p>
      )}
      {state === "open" && reply?.available && reply.text && (
        <div className="rounded-xl border bg-muted/20 p-4">
          <TutorText text={reply.text} />
          <p className="mt-3 text-xs text-muted-foreground">
            AI-written{reply.level_label ? `, explained for your level (${reply.level_label.toLowerCase()})` : ""}. Check it with your textbook or notes.
          </p>
        </div>
      )}
    </div>
  );
}
