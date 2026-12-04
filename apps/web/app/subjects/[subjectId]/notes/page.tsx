import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { BookOpen, Upload } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { TabLinks } from "@/components/ui/tab-links";
import { browseChoice, type BrowseChoice, type NoteCard } from "@/lib/notes";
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

/** A topic's notes (with its module's and subject's), or everything for one module. */
async function browseNotes(supabase: Awaited<ReturnType<typeof createClient>>, choice: BrowseChoice | null): Promise<NoteCard[]> {
  if (!choice) return [];
  const { data } = choice.kind === "module"
    ? await supabase.rpc("list_module_notes", { p_unit_id: choice.id })
    : await supabase.rpc("list_topic_notes", { p_topic_id: choice.id });
  return (data ?? []) as NoteCard[];
}

function tabHref(tab: "browse" | "share", topicId: string): string {
  const params = new URLSearchParams({ tab });
  if (topicId) params.set("topic", topicId);
  return `?${params.toString()}`;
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
  const sp = await searchParams;
  const topicParam = sp.topic;
  const tab = sp.tab === "share" ? "share" : "browse";
  if (!UUID.test(subjectId)) notFound();
  const supabase = await createClient();
  const [subject, units] = await Promise.all([
    supabase.from("subjects").select("id, code, name").eq("id", subjectId).maybeSingle(),
    supabase.from("syllabus_units").select("id, unit_no, title, syllabus_topics(id, name)").eq("subject_id", subjectId).order("unit_no"),
  ]);
  if (!subject.data) notFound();
  const groups: TopicGroup[] = (units.data ?? []).map((u) => ({
    unitId: u.id,
    unitNo: u.unit_no,
    title: u.title,
    topics: [...u.syllabus_topics].sort((a, b) => a.name.localeCompare(b.name)),
  }));
  const choice = browseChoice(topicParam, groups);
  const topicId = choice?.kind === "topic" ? choice.id : "";
  const chosenModule = choice?.kind === "module" ? groups.find((g) => g.unitId === choice.id) : undefined;
  const heading = chosenModule
    ? `Module ${chosenModule.unitNo}: all notes`
    : groups.flatMap((g) => g.topics).find((t) => t.id === topicId)?.name;
  const notes = await browseNotes(supabase, tab === "browse" ? choice : null);

  return (
    <>
      <Link href={`/subjects/${subject.data.id}`} className="text-sm text-muted-foreground underline">← {subject.data.code}</Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Notes</h1>
        <p className="text-sm text-muted-foreground">{subject.data.name}</p>
      </div>
      <TabLinks
        label="Notes"
        tabs={[
          { href: tabHref("browse", topicId), label: "Browse notes", active: tab === "browse", icon: <BookOpen className="size-4" aria-hidden /> },
          { href: tabHref("share", topicId), label: "Share your notes", active: tab === "share", icon: <Upload className="size-4" aria-hidden /> },
        ]}
      />
      {tab === "browse" ? (
        <section aria-label="Browse notes" className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">Notes shared by students and teachers, best-voted first. Pick a whole module, or one topic (with notes on its module and the subject).</p>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label className="flex flex-1 flex-col gap-1.5 text-sm">
              <span className="font-medium">Topic</span>
              <select name="topic" defaultValue={choice ? (chosenModule ? `module:${chosenModule.unitId}` : topicId) : ""} className="h-10 rounded-lg border border-input bg-background px-3 text-sm">
                <option value="">Choose a module or topic…</option>
                {groups.map((g) => (
                  <optgroup key={g.unitNo} label={`Module ${g.unitNo}: ${g.title}`}>
                    <option value={`module:${g.unitId}`}>{`Module ${g.unitNo}: all notes`}</option>
                    {g.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <button type="submit" className={buttonVariants({ size: "lg" })}>Show notes</button>
          </form>
          {choice ? (
            <section aria-label={`Notes for ${heading}`} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{heading}</h2>
                <Link href={tabHref("share", topicId)} className="text-sm underline">{chosenModule ? "Share notes for this module" : "Share notes for this topic"}</Link>
              </div>
              <NotesList key={choice.id} notes={notes} />
            </section>
          ) : (
            <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              Choose a module or a topic above to see its notes.
            </div>
          )}
        </section>
      ) : (
        <section aria-label="Share your notes" className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Upload your notes for one topic, a whole module or the whole subject. Classmates can vote on them; good notes earn you reputation.
          </p>
          <NoteUpload subjectId={subject.data.id} groups={groups} initialTopicId={topicId} />
        </section>
      )}
    </>
  );
}
