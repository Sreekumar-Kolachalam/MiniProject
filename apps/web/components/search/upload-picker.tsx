"use client";

import { FileText, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { uploadHref, type UploadChoice } from "@/lib/upload";

const CHOICES: { value: UploadChoice; label: string; hint: string }[] = [
  { value: "notes", label: "Notes", hint: "Your own notes for a topic" },
  { value: "paper", label: "Question paper", hint: "A previous-year VTU paper" },
];
const field = "h-10 rounded-lg border border-input bg-background px-3 text-sm";

/** The Upload box on Search: pick what and which subject, then open that upload form. */
export function UploadPicker({ subjects }: { subjects: { id: string; code: string }[] }) {
  const router = useRouter();
  const [choice, setChoice] = useState<UploadChoice>("notes");
  const [subject, setSubject] = useState("");
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!subject) return setError("Choose a subject first.");
    router.push(uploadHref(choice, subject));
  }

  return (
    <section aria-labelledby="upload-title" className="flex flex-col gap-3 rounded-xl border p-4">
      <h2 id="upload-title" className="flex items-center gap-2 font-semibold">
        <Upload className="size-4" aria-hidden /> Upload notes or a question paper
      </h2>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">What are you uploading?</legend>
          {CHOICES.map((c) => (
            <label
              key={c.value}
              className="flex flex-1 cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-muted"
            >
              <input
                type="radio"
                name="upload-kind"
                value={c.value}
                checked={choice === c.value}
                onChange={() => setChoice(c.value)}
                className="mt-0.5 size-4"
              />
              <span className="flex flex-col">
                <span className="flex items-center gap-1 font-medium"><FileText className="size-3.5" aria-hidden />{c.label}</span>
                <span className="text-xs text-muted-foreground">{c.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
            <span className="font-medium">Subject</span>
            <select
              value={subject}
              onChange={(e) => { setSubject(e.target.value); setError(null); }}
              className={field}
              aria-invalid={error ? true : undefined}
            >
              <option value="">Choose a subject…</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
            </select>
          </label>
          <Button type="submit" size="lg">Continue</Button>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    </section>
  );
}
