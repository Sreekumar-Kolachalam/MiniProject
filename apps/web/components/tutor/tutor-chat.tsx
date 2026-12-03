"use client";

import { Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { CHECK_RESULT, sendTutorMessage, type ChatMessage, type TutorMessageBody, type TutorReply } from "@/lib/tutor";
import { cn } from "@/lib/utils";

import { TutorText } from "./tutor-text";

type Send = (body: TutorMessageBody) => Promise<TutorReply>;

const defaultSend: Send = async (body) => {
  const { data } = await createClient().auth.getSession();
  return sendTutorMessage(data.session?.access_token ?? "", body);
};

export type SubjectOption = { id: string; code: string; name: string; topics: { id: string; name: string; unit: number }[] };

const STARTERS = ["Explain this topic from the start", "Give me an easy example", "Quiz me with one question", "What do examiners look for here?"];

/**
 * The AI tutor chat (change request #14). It teaches at the student's level (from their check-ins
 * and quick checks), asks a check question, and explains again differently when the answer is off.
 */
export function TutorChat({
  chatId,
  initial = [],
  subjects,
  subjectId,
  topicId,
  aiOn,
  send = defaultSend,
}: {
  chatId: string | null;
  initial?: ChatMessage[];
  subjects: SubjectOption[];
  subjectId?: string;
  topicId?: string;
  aiOn: boolean;
  send?: Send;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState(initial);
  const [subject, setSubject] = useState(subjectId ?? subjects[0]?.id ?? "");
  const [topic, setTopic] = useState(topicId ?? "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [verdicts, setVerdicts] = useState<Record<number, number>>({});
  const end = useRef<HTMLDivElement>(null);
  const topics = subjects.find((s) => s.id === subject)?.topics ?? [];

  useEffect(() => {
    void end.current?.scrollIntoView?.({ block: "end" }); // may return a Promise in new browsers
  }, [messages.length]);

  async function ask(message: string) {
    const clean = message.trim();
    if (!clean || busy) return;
    setBusy(true);
    setNote(null);
    setMessages((m) => [...m, { role: "student", content: clean }]);
    setText("");
    try {
      const body: TutorMessageBody = chatId ? { chat_id: chatId, text: clean } : { subject_id: subject, ...(topic ? { topic_id: topic } : {}), text: clean };
      const reply = await send(body);
      if (!reply.available || !reply.text) {
        setMessages((m) => m.slice(0, -1));
        setText(clean);
        setNote(reply.reason ?? "The tutor isn't available right now.");
        return;
      }
      const index = messages.length + 1;
      setMessages((m) => [...m, { role: "tutor", content: reply.text ?? "" }]);
      if (reply.check !== null) setVerdicts((v) => ({ ...v, [index]: reply.check ?? 0 }));
      if (!chatId && reply.chat_id) router.replace(`/tutor?chat=${reply.chat_id}`);
    } catch (e) {
      setMessages((m) => m.slice(0, -1));
      setText(clean);
      setNote(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!aiOn) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-sm">
        <p className="font-medium">The tutor needs an AI.</p>
        <p className="mt-1 text-muted-foreground">
          Choose StudyPilot&apos;s built-in AI (free) or your own key in <Link href="/settings" className="underline">Settings</Link>.
          Without AI you still have each topic&apos;s past questions with answer steps, example answers and shared notes in{" "}
          <Link href="/study" className="underline">Study for exam</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {!chatId && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Subject
            <select value={subject} onChange={(e) => { setSubject(e.target.value); setTopic(""); }} className="h-10 rounded-lg border border-input bg-background px-3 font-normal">
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Topic (optional)
            <select value={topic} onChange={(e) => setTopic(e.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 font-normal">
              <option value="">Whole subject</option>
              {topics.map((t) => <option key={t.id} value={t.id}>Module {t.unit} · {t.name}</option>)}
            </select>
          </label>
        </div>
      )}

      <div aria-live="polite" className="flex flex-col gap-3">
        {messages.length === 0 && (
          <div className="flex flex-col gap-2 rounded-xl border bg-muted/20 p-4 text-sm">
            <p>Ask anything about the subject. The tutor explains at your pace, then checks you got it with a small question.</p>
            <div className="flex flex-wrap gap-2">
              {STARTERS.map((s) => (
                <button key={s} type="button" onClick={() => void ask(s)} disabled={busy} className="min-h-9 rounded-full border bg-background px-3 hover:bg-muted">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cn("max-w-[92%] rounded-2xl px-4 py-3", m.role === "student" ? "self-end bg-foreground text-background" : "self-start border bg-card")}>
            {m.role === "tutor" ? (
              <>
                {i in verdicts && <p className="mb-1 text-xs font-semibold">{CHECK_RESULT[verdicts[i]]}</p>}
                <TutorText text={m.content} />
              </>
            ) : (
              <p className="whitespace-pre-line text-sm">{m.content}</p>
            )}
          </div>
        ))}
        {busy && <p className="self-start text-sm text-muted-foreground">The tutor is writing…</p>}
        <div ref={end} />
      </div>

      {note && <p role="alert" className="text-sm text-destructive">{note} <Link href="/settings" className="underline">AI settings</Link></p>}
      <form onSubmit={(e) => { e.preventDefault(); void ask(text); }} className="flex items-end gap-2">
        <label htmlFor="tutor-input" className="sr-only">Your message</label>
        <textarea
          id="tutor-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void ask(text);
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder={messages.length ? "Answer the check question, or ask something else…" : "e.g. I don't get the spiral model"}
          className="min-h-12 flex-1 resize-y rounded-xl border border-input bg-background px-3 py-2 text-sm"
        />
        <Button type="submit" disabled={busy || !text.trim() || !subject} aria-label="Send">
          <Send className="size-4" aria-hidden />
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">AI can be wrong: check with your notes. Only your messages and the topic go to the AI, never your name, email or USN.</p>
    </div>
  );
}
