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

export type TopicGroup = { unitNo: number; title: string; topics: { id: string; name: string }[] };

type Props = {
  subjectId: string;
  groups: TopicGroup[];
  initialTopicId: string;
  /** Injected in tests: uploads + registers, returns an error or null. */
  submit?: (file: File, values: { title: string; topicId: string; share: boolean }) => Promise<string | null>;
};

const selectClass = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";

export function NoteUpload({ subjectId, groups, initialTopicId, submit }: Props) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [topicId, setTopicId] = useState(initialTopicId);
  const [share, setShare] = useState(true);
  const [copyright, setCopyright] = useState(false);
  const [errors, setErrors] = useState<NoteFormErrors>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function uploadAndRegister(f: File, values: { title: string; topicId: string; share: boolean }) {
    const prepared = await prepareUpload(f, subjectId);
    if (typeof prepared === "string") return prepared;
    const supabase = createClient();
    const { error } = await supabase.storage.from("notes").upload(prepared.path, f, { contentType: prepared.contentType, upsert: false });
    if (error && !/already exists|duplicate/i.test(error.message)) return `Upload failed: ${error.message}`;
    const { data } = await supabase.auth.getSession();
    const result = await registerNote(data.session?.access_token ?? "", {
      subject_id: subjectId, topic_id: values.topicId, title: values.title, share: values.share, file_path: prepared.path,
    });
    return result.duplicate ? "duplicate" : null;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: NoteFormErrors = {};
    const fileError = checkFileBasics(file);
    if (fileError) found.file = fileError;
    const parsed = noteFormSchema.safeParse({ title, topicId, copyright });
    if (!parsed.success) for (const i of parsed.error.issues) found[i.path[0] as keyof NoteFormErrors] ??= i.message;
    setErrors(found);
    if (Object.keys(found).length || !file || !parsed.success) return;
    setBusy(true);
    try {
      const result = await (submit ?? uploadAndRegister)(file, { title: parsed.data.title, topicId, share });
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
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 rounded-lg border p-3">
      <p className="text-sm font-medium">Share your notes</p>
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
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="note-topic">Topic</Label>
        <select id="note-topic" className={selectClass} value={topicId} onChange={(e) => setTopicId(e.target.value)}>
          <option value="">Choose topic…</option>
          {groups.map((g) => (
            <optgroup key={g.unitNo} label={`Unit ${g.unitNo}: ${g.title}`}>
              {g.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </optgroup>
          ))}
        </select>
        {errors.topicId && <p role="alert" className="text-xs text-destructive">{errors.topicId}</p>}
      </div>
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
