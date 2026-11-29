"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

export type KbDocument = {
  id: string;
  title: string;
  source_url: string | null;
  last_updated: string;
  body: string;
  status: "queued" | "indexed" | "failed";
};
export type Draft = Omit<KbDocument, "id" | "status"> & { id?: string };

type Save = (collegeId: string, draft: Draft) => Promise<string | null>;

const defaultSave: Save = async (collegeId, { id, ...values }) => {
  const supabase = createClient();
  const row = { ...values, source_url: values.source_url || null };
  const { error } = id
    ? await supabase.from("kb_documents").update(row).eq("id", id)
    : await supabase.from("kb_documents").insert({ ...row, college_id: collegeId });
  return error ? error.message : null;
};

/** Checks before saving; the database checks the same limits. */
export function draftProblems(d: Draft): string[] {
  const problems: string[] = [];
  if (d.title.trim().length < 3) problems.push("Give the document a title.");
  if (d.source_url && !/^https?:\/\//.test(d.source_url)) problems.push("The source link must start with http:// or https://.");
  if (d.body.trim().length < 20) problems.push("Paste the document's text.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.last_updated)) problems.push("Pick the date it was last updated.");
  return problems;
}

export function DocumentEditor({
  collegeId,
  documents,
  today,
  save = defaultSave,
}: {
  collegeId: string;
  documents: KbDocument[];
  today: string;
  save?: Save;
}) {
  const router = useRouter();
  const empty: Draft = { title: "", source_url: "", last_updated: today, body: "" };
  const [draft, setDraft] = useState<Draft>(empty);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problems = draftProblems(draft);
    if (problems.length) return setMessage(problems.join(" "));
    const error = await save(collegeId, draft);
    setMessage(error ? `Couldn't save: ${error}` : "Saved. It will be searchable in a minute.");
    if (!error) {
      setDraft(empty);
      router.refresh();
    }
  }

  const set = (key: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} className="flex flex-col gap-3 rounded-lg border p-4" aria-label="Document">
        <h2 className="font-semibold">{draft.id ? "Update document" : "Add a document"}</h2>
        <div className="flex flex-col gap-1">
          <Label htmlFor="kb-title">Title</Label>
          <Input id="kb-title" value={draft.title} onChange={set("title")} maxLength={200} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="kb-url">Source link (public page)</Label>
            <Input id="kb-url" value={draft.source_url ?? ""} onChange={set("source_url")} placeholder="https://" />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="kb-date">Last updated</Label>
            <Input id="kb-date" type="date" value={draft.last_updated} onChange={set("last_updated")} />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="kb-body">Text</Label>
          <textarea
            id="kb-body"
            value={draft.body}
            onChange={set("body")}
            rows={10}
            className="rounded-lg border border-input bg-background p-3 text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Public information only: no student records or staff phone numbers (phone numbers and emails are removed anyway).
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit">{draft.id ? "Save changes" : "Add document"}</Button>
          {draft.id && <Button type="button" variant="ghost" onClick={() => setDraft(empty)}>Cancel</Button>}
          {message && <p role="status" className="text-sm">{message}</p>}
        </div>
      </form>
      <section aria-labelledby="kb-list" className="flex flex-col gap-2">
        <h2 id="kb-list" className="font-semibold">Documents ({documents.length})</h2>
        {documents.length === 0 && <p className="text-sm text-muted-foreground">No documents yet.</p>}
        <ul className="flex flex-col gap-2">
          {documents.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <span>
                <span className="font-medium">{d.title}</span>
                <span className="block text-xs text-muted-foreground">
                  Updated {d.last_updated} · {d.status === "indexed" ? "searchable" : d.status === "queued" ? "indexing…" : "indexing failed"}
                </span>
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => setDraft({ ...d })}>Edit</Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
