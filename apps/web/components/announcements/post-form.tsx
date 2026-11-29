"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { prepareAnnouncement, type PreparedAnnouncement } from "@/lib/ai";
import { fromLocalInput, postSchema, SOURCE_LABEL, toLocalInput, type Source } from "@/lib/announcements";
import { createClient } from "@/lib/supabase/client";

type PostValues = { title: string; body: string; subject_id: string | null; source: Source; deadline: string | null };

type Props = {
  collegeId: string;
  subjects: { id: string; code: string }[];
  /** Injected in tests. */
  prepare?: (title: string, body: string, subjectId: string) => Promise<PreparedAnnouncement>;
  post?: (values: PostValues) => Promise<string | null>;
};

const field = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";

export function PostForm({ collegeId, subjects, prepare, post }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [source, setSource] = useState<Source>("class");
  const [deadline, setDeadline] = useState("");
  const [checked, setChecked] = useState<PreparedAnnouncement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function defaultPrepare(t: string, b: string, s: string) {
    const { data } = await createClient().auth.getSession();
    return prepareAnnouncement(data.session?.access_token ?? "", { title: t, body: b, ...(s ? { subject_id: s } : {}) });
  }

  async function defaultPost(v: PostValues) {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    const { error: e } = await supabase.from("announcements").insert({ ...v, college_id: collegeId, author_id: data.user?.id });
    return e ? "Couldn't post. Check the details and try again." : null;
  }

  async function check() {
    const parsed = postSchema.safeParse({ title, body, source, deadline: null });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setError(null);
    setBusy(true);
    try {
      const result = await (prepare ?? defaultPrepare)(parsed.data.title, body, subjectId);
      setChecked(result);
      setDeadline(result.deadline ? toLocalInput(result.deadline) : "");
    } catch {
      setError("Couldn't check the text right now. You can still set the deadline yourself.");
      setChecked({ deadline: null, matched: null, duplicates: [] });
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    const result = await (post ?? defaultPost)({
      title: title.trim(), body: body.trim(), subject_id: subjectId || null, source,
      deadline: deadline ? fromLocalInput(deadline) : null,
    });
    setBusy(false);
    if (result) return setError(result);
    setTitle(""); setBody(""); setChecked(null); setDeadline("");
    router.refresh();
  }

  return (
    <section aria-label="Post an announcement" className="flex flex-col gap-3 rounded-lg border p-3">
      <p className="text-sm font-medium">Share a deadline or change</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ann-title">Title</Label>
        <Input id="ann-title" value={title} onChange={(e) => { setTitle(e.target.value); setChecked(null); }} placeholder="e.g. IA-2 for BCS501 on 12/12" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ann-body">Details (optional)</Label>
        <textarea id="ann-body" rows={2} value={body} onChange={(e) => { setBody(e.target.value); setChecked(null); }} className="rounded-lg border border-input bg-background p-2 text-sm" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ann-subject">Subject</Label>
          <select id="ann-subject" className={field} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="">Whole class</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ann-source">Where did you hear it?</Label>
          <select id="ann-source" className={field} value={source} onChange={(e) => setSource(e.target.value as Source)}>
            {(Object.keys(SOURCE_LABEL) as Source[]).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
          </select>
        </div>
      </div>

      {!checked ? (
        <Button type="button" onClick={check} disabled={busy}>{busy ? "Checking…" : "Next: check the deadline"}</Button>
      ) : (
        <>
          {checked.duplicates.length > 0 && (
            <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
              <p className="font-medium">This might already be posted:</p>
              <ul className="list-disc pl-5">
                {checked.duplicates.map((d) => <li key={d.id}>{d.title} ({d.state})</li>)}
              </ul>
              <p>If it&apos;s the same, confirm that post instead of posting again.</p>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ann-deadline">Deadline (India time)</Label>
            <Input id="ann-deadline" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              {checked.matched ? `We read “${checked.matched}”. Check it's right.` : "We didn't find a date. Add one if there is a deadline."}
            </p>
          </div>
          <Button type="button" onClick={submit} disabled={busy}>{busy ? "Posting…" : "Post"}</Button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
