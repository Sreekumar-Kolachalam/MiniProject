import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import type { NoteCard } from "@/lib/notes";
import { createClient } from "@/lib/supabase/server";

import { NotesList } from "./notes-list";
import { NoteUpload, type TopicGroup } from "./note-upload";

export const metadata = { title: "Notes · StudyPilot" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function NotesPage({ params, searchParams }: PageProps<"/subjects/[subjectId]/notes">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading notes…</p>}>
        <NotesContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NotesContent({
  params,
  searchParams,
}: {
  params: Promise<{ subjectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { subjectId } = await params;
  const topicParam = (await searchParams).topic;
  if (!UUID.test(subjectId)) notFound();
  const supabase = await createClient();
  const [subject, units] = await Promise.all([
    supabase.from("subjects").select("id, code, name").eq("id", subjectId).maybeSingle(),
    supabase.from("syllabus_units").select("unit_no, title, syllabus_topics(id, name)").eq("subject_id", subjectId).order("unit_no"),
  ]);
  if (!subject.data) notFound();
  const groups: TopicGroup[] = (units.data ?? []).map((u) => ({
    unitNo: u.unit_no,
    title: u.title,
    topics: [...u.syllabus_topics].sort((a, b) => a.name.localeCompare(b.name)),
  }));
  const allTopics = groups.flatMap((g) => g.topics);
  const topicId = typeof topicParam === "string" && allTopics.some((t) => t.id === topicParam) ? topicParam : "";
  const topicName = allTopics.find((t) => t.id === topicId)?.name;
  const notes = topicId ? ((await supabase.rpc("list_topic_notes", { p_topic_id: topicId })).data ?? []) as NoteCard[] : [];

  return (
    <>
      <Link href={`/subjects/${subject.data.id}`} className="text-sm text-muted-foreground underline">← {subject.data.code}</Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Notes</h1>
        <p className="text-sm text-muted-foreground">{subject.data.name}</p>
      </div>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="flex flex-1 flex-col gap-1.5 text-sm">
          <span className="font-medium">Topic</span>
          <select name="topic" defaultValue={topicId} className="h-10 rounded-lg border border-input bg-background px-3 text-sm">
            <option value="">Choose a topic…</option>
            {groups.map((g) => (
              <optgroup key={g.unitNo} label={`Unit ${g.unitNo}: ${g.title}`}>
                {g.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <button type="submit" className="h-10 rounded-lg border px-4 text-sm">Show notes</button>
      </form>
      {topicId ? (
        <section aria-label={`Notes for ${topicName}`} className="flex flex-col gap-2">
          <h2 className="font-semibold">{topicName}</h2>
          <NotesList key={topicId} notes={notes} />
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">Choose a topic to see notes, sorted by votes.</p>
      )}
      <NoteUpload subjectId={subject.data.id} groups={groups} initialTopicId={topicId} />
    </>
  );
}
