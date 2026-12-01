import { Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { TutorChat, type SubjectOption } from "@/components/tutor/tutor-chat";
import { loadAiPrefs } from "@/lib/ai-features-server";
import { loadStudentSubjects } from "@/lib/my-subjects-server";
import { createClient } from "@/lib/supabase/server";
import type { ChatMessage } from "@/lib/tutor";
import { cn } from "@/lib/utils";

import { DeleteChat } from "./delete-chat";

export const metadata = { title: "AI Tutor · StudyPilot" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Params = Promise<Record<string, string | string[] | undefined>>;

/** The AI tutor (change request #14): chats per subject or topic, taught at the student's level. */
export default function TutorPage({ searchParams }: { searchParams: Params }) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">AI Tutor</h1>
        <p className="text-sm text-muted-foreground">
          Explains topics at your pace, checks you understood with a small question, and tries another way if not.
          It learns your level from your check-ins and quick checks.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your chats…</p>}>
        <Tutor searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type ChatRow = { id: string; title: string; updated_at: string; subject: { code: string } | { code: string }[] | null };
type UnitRow = { subject_id: string; unit_no: number; syllabus_topics: { id: string; name: string }[] };

function param(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && UUID.test(value) ? value : undefined;
}

async function Tutor({ searchParams }: { searchParams: Params }) {
  await connection();
  const params = await searchParams;
  const chatId = param(params.chat) ?? null;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/tutor");

  const [ctx, { data: chats }, ai] = await Promise.all([
    loadStudentSubjects(supabase, userId),
    supabase.from("tutor_chats").select("id, title, updated_at, subject:subjects(code)").order("updated_at", { ascending: false }).limit(30),
    loadAiPrefs(),
  ]);
  const mine = ctx ? (ctx.chosen.length ? ctx.chosen : ctx.offered) : [];
  const { data: units } = mine.length
    ? await supabase.from("syllabus_units").select("subject_id, unit_no, syllabus_topics(id, name)").in("subject_id", mine.map((s) => s.id)).order("unit_no")
    : { data: [] as UnitRow[] };
  const subjects: SubjectOption[] = mine.map((s) => ({
    id: s.id,
    code: s.code,
    name: s.name,
    topics: ((units ?? []) as UnitRow[])
      .filter((u) => u.subject_id === s.id)
      .flatMap((u) => u.syllabus_topics.map((t) => ({ id: t.id, name: t.name, unit: u.unit_no }))),
  }));

  let messages: ChatMessage[] = [];
  let title: string | null = null;
  if (chatId) {
    const [{ data: chat }, { data: rows }] = await Promise.all([
      supabase.from("tutor_chats").select("title").eq("id", chatId).maybeSingle(),
      supabase.from("tutor_messages").select("role, content").eq("chat_id", chatId).order("created_at"),
    ]);
    if (!chat) redirect("/tutor");
    title = chat.title;
    messages = (rows ?? []) as ChatMessage[];
  }

  return (
    <div className="grid gap-5 md:grid-cols-[240px_1fr]">
      <nav aria-label="Your tutor chats" className="flex flex-col gap-1">
        <Link href="/tutor" className={cn("mb-1 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted", !chatId && "bg-muted")}>
          <Plus className="size-4" aria-hidden /> New chat
        </Link>
        {(chats as ChatRow[] | null)?.map((c) => {
          const subject = Array.isArray(c.subject) ? c.subject[0] : c.subject;
          return (
            <Link
              key={c.id}
              href={`/tutor?chat=${c.id}`}
              aria-current={c.id === chatId ? "page" : undefined}
              className={cn("rounded-lg px-3 py-2 text-sm hover:bg-muted", c.id === chatId && "bg-muted font-medium")}
            >
              <span className="block truncate">{c.title}</span>
              <span className="block text-xs text-muted-foreground">{subject?.code}</span>
            </Link>
          );
        })}
      </nav>
      <section aria-label={title ?? "New chat"} className="flex min-w-0 flex-col gap-3">
        {title && (
          <div className="flex items-center justify-between gap-2">
            <h2 className="truncate font-semibold">{title}</h2>
            <DeleteChat chatId={chatId ?? ""} />
          </div>
        )}
        {subjects.length === 0 && !chatId ? (
          <p className="text-sm text-muted-foreground">Pick your subjects first on the <Link href="/dashboard" className="underline">dashboard</Link>.</p>
        ) : (
          <TutorChat
            key={chatId ?? "new"}
            chatId={chatId}
            initial={messages}
            subjects={subjects}
            subjectId={param(params.subject)}
            topicId={param(params.topic)}
            aiOn={ai.ai_features}
          />
        )}
      </section>
    </div>
  );
}
