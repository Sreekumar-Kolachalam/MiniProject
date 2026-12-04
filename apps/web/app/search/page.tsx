import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { AskAi } from "@/components/ai/ask-ai";
import { AnswerGuide } from "@/components/guide/answer-guide";
import { UploadPicker } from "@/components/search/upload-picker";
import { loadAiPrefs } from "@/lib/ai-features-server";
import { searchContent, type SearchResult } from "@/lib/ai";
import { browseSubject } from "@/lib/search-browse";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Search and upload · StudyPilot" };

const KINDS = [
  { value: "", label: "Everything" },
  { value: "question", label: "Questions" },
  { value: "note", label: "Notes" },
  { value: "topic", label: "Syllabus topics" },
];
const field = "h-10 rounded-lg border border-input bg-background px-3 text-sm";

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline">← Your subjects</Link>
      <h1 className="text-2xl font-semibold tracking-tight">Search and upload</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Searching…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function one(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

async function Results({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const q = one(sp.q).trim();
  const subject = one(sp.subject);
  const unit = Number(one(sp.unit)) || undefined;
  const type = one(sp.type);
  const supabase = await createClient();
  const { data: subjects } = await supabase.from("subjects").select("id, code").order("code").limit(50);

  const ai = await loadAiPrefs();
  let results: SearchResult[] | null = null;
  let failed = false;
  // Empty box but a subject chosen: list everything for it (narrowed by module and type).
  const browsing = q.length < 2 && Boolean(subject);
  if (browsing) {
    results = await browseSubject(supabase, { subject, unit, type });
  } else if (q.length >= 2) {
    const { data } = await supabase.auth.getSession();
    try {
      results = (await searchContent(data.session?.access_token ?? "", { q, subject_id: subject || undefined, unit_no: unit, type: type || undefined })).results;
    } catch {
      failed = true;
    }
  }

  return (
    <>
      <UploadPicker subjects={subjects ?? []} />
      <form method="get" role="search" className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">Search questions, notes and topics</span>
          <input name="q" defaultValue={q} placeholder="e.g. cocomo, spiral model, use case" className={field} />
        </label>
        <select name="subject" defaultValue={subject} aria-label="Subject" className={field}>
          <option value="">All subjects</option>
          {(subjects ?? []).map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
        </select>
        <select name="unit" defaultValue={unit ?? ""} aria-label="Module" className={field}>
          <option value="">All modules</option>
          {[1, 2, 3, 4, 5].map((u) => <option key={u} value={u}>Module {u}</option>)}
        </select>
        <select name="type" defaultValue={type} aria-label="Type" className={field}>
          {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
        <button type="submit" className="h-10 rounded-lg bg-primary px-4 text-sm text-primary-foreground">Search</button>
      </form>

      {failed && <p role="alert" className="text-sm text-destructive">Search isn&apos;t available right now. Try again in a minute.</p>}
      {sp.q !== undefined && q.length < 2 && !subject && (
        <p role="status" className="text-sm text-muted-foreground">Type a word to search for (for example &ldquo;shell&rdquo; or &ldquo;cocomo&rdquo;), or choose a subject to see everything in it.</p>
      )}
      {browsing && results && (
        <p role="status" className="text-sm text-muted-foreground">
          {results.length === 0 ? "Nothing here yet for this subject and module." : `Everything in this subject${unit ? `, module ${unit}` : ""}: ${results.length} items. Type a word to narrow it down.`}
        </p>
      )}
      {!browsing && results && results.length === 0 && <p className="text-sm text-muted-foreground">Nothing found for &ldquo;{q}&rdquo;. Try fewer or different words.</p>}
      {!browsing && ai.ai_features && results && results.length > 0 && (
        <AskAi
          label="Write an answer from these sources"
          feature={{ kind: "search-answer", body: { q, subject_id: subject || undefined } }}
        />
      )}
      {results && results.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label={browsing ? "Everything in this subject" : `Results for ${q}`}>
          {results.map((r) => <ResultCard key={`${r.kind}-${r.id}`} r={r} />)}
        </ul>
      )}
    </>
  );
}

const BADGE: Record<SearchResult["kind"], string> = { question: "Question", note: "Notes", topic: "Syllabus" };

function ResultCard({ r }: { r: SearchResult }) {
  const href =
    r.kind === "question" ? `/questions/${r.id}` : r.kind === "note" ? `/subjects/${r.subject_id}/notes` : `/subjects/${r.subject_id}`;
  return (
    <li className="flex flex-col gap-1 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">{BADGE[r.kind]}</span>
        <span className="font-mono">{r.subject_code}</span>
        {r.unit_no && <span>Module {r.unit_no}</span>}
        {r.topic_name && r.kind !== "topic" && <span>{r.topic_name}</span>}
        {r.source && <span>· {r.source}</span>}
        {r.kind === "note" && <span>· {r.votes} votes</span>}
      </div>
      <Link href={href} className="font-medium underline-offset-2 hover:underline">{r.kind === "question" ? r.snippet : r.title}</Link>
      {r.kind === "note" && r.snippet && <p className="line-clamp-2 text-sm text-muted-foreground">{r.snippet}</p>}
      {r.kind === "topic" && r.snippet && <p className="text-sm text-muted-foreground">{r.snippet}</p>}
      {r.kind === "question" && <AnswerGuide question={r.snippet ?? r.title} marks={null} compact />}
    </li>
  );
}
