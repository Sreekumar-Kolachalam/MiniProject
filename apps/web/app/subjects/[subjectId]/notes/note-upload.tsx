"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { registerNote } from "@/lib/ai";
import { noteFormSchema, type NoteFormErrors } from "@/lib/notes";
import { createClient } from "@/lib/supabase/client";
import { checkFileBasics, prepareUpload } from "@/lib/upload";

export type TopicGroup = { unitId: string; unitNo: number; title: string; topics: { id: string; name: string }[] };

/** What the form sends: a module id or "all" (whole subject), and a topic id or "" (whole module). */
type Values = { title: string; unitId: string; topicId: string; share: boolean };

type Props = {
  subjectId: string;
  groups: TopicGroup[];
  initialTopicId: string;
  /** Injected in tests: uploads + registers, returns an error or null. */
  submit?: (file: File, values: Values) => Promise<string | null>;
};

const selectClass = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";

export function NoteUpload({ subjectId, groups, initialTopicId, submit }: Props) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [unitId, setUnitId] = useState(groups.find((g) => g.topics.some((t) => t.id === initialTopicId))?.unitId ?? "");
  const [topicId, setTopicId] = useState(initialTopicId);
  const topics = groups.find((g) => g.unitId === unitId)?.topics ?? [];
  const [share, setShare] = useState(true);
  const [copyright, setCopyright] = useState(false);
  const [errors, setErrors] = useState<NoteFormErrors>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function uploadAndRegister(f: File, values: Values) {
    const prepared = await prepareUpload(f, subjectId);
    if (typeof prepared === "string") return prepared;
    const supabase = createClient();
    const { error } = await supabase.storage.from("notes").upload(prepared.path, f, { contentType: prepared.contentType, upsert: false });
    if (error && !/already exists|duplicate/i.test(error.message)) return `Upload failed: ${error.message}`;
    const { data } = await supabase.auth.getSession();
    const result = await registerNote(data.session?.access_token ?? "", {
      subject_id: subjectId,
      unit_id: values.unitId === "all" ? null : values.unitId,
      topic_id: values.topicId || null,
      title: values.title, share: values.share, file_path: prepared.path,
    });
    return result.duplicate ? "duplicate" : null;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: NoteFormErrors = {};
    const fileError = checkFileBasics(file);
    if (fileError) found.file = fileError;
    const parsed = noteFormSchema.safeParse({ title, unitId, topicId, copyright });
    if (!parsed.success) for (const i of parsed.error.issues) found[i.path[0] as keyof NoteFormErrors] ??= i.message;
    setErrors(found);
    if (Object.keys(found).length || !file || !parsed.success) return;
    setBusy(true);
    try {
      const result = await (submit ?? uploadAndRegister)(file, { title: parsed.data.title, unitId, topicId, share });
      if (result && result !== "duplicate") setErrors({ form: result });
      else {
        setDone(result === "duplicate" ? "Someone already shared this exact file, so it's listed once." : "Thanks! Your notes will appear in a minute.");
        router.refresh();
      }
    } catch {
      setErrors({ form: "Couldn't upload right now. Try again." });
    } finally {
      setBusy(false);
    }
  }

  if (done) return <p role="status" className="rounded-lg border p-3 text-sm">{done}</p>;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="note-file">File (PDF, JPG or PNG, up to 15 MB)</Label>
        <Input id="note-file" type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        {errors.file && <p role="alert" className="text-xs text-destructive">{errors.file}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="note-title">Title</Label>
        <Input id="note-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. COCOMO II in one page" />
        {errors.title && <p role="alert" className="text-xs text-destructive">{errors.title}</p>}
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">What do these notes cover?</legend>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="note-unit">Module</Label>
          <select
            id="note-unit"
            className={selectClass}
            value={unitId}
            onChange={(e) => {
              setUnitId(e.target.value);
              setTopicId("");
            }}
          >
            <option value="">Choose a module…</option>
            {groups.map((g) => <option key={g.unitId} value={g.unitId}>{`Module ${g.unitNo}: ${g.title}`}</option>)}
            <option value="all">All modules (the whole subject)</option>
          </select>
          {errors.unitId && <p role="alert" className="text-xs text-destructive">{errors.unitId}</p>}
        </div>
        {unitId && unitId !== "all" && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="note-topic">Topic (optional)</Label>
            <select id="note-topic" className={selectClass} value={topicId} onChange={(e) => setTopicId(e.target.value)}>
              <option value="">The whole module</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={share} onChange={(e) => setShare(e.target.checked)} />
        Share with students of this subject at my university
      </label>
      <label className="flex items-start gap-2 text-xs">
        <input type="checkbox" className="mt-0.5 size-4" checked={copyright} onChange={(e) => setCopyright(e.target.checked)} />
        <span>These are my own notes (or a question paper/syllabus). They are not textbook scans or paid coaching material. Anyone can report copyrighted material and we take it down.</span>
      </label>
      {errors.copyright && <p role="alert" className="text-xs text-destructive">{errors.copyright}</p>}
      {errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}
      <Button type="submit" disabled={busy}>{busy ? "Uploading…" : "Share notes"}</Button>
    </form>
  );
}
