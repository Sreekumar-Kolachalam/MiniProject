"use client";

import { useState, type FormEvent } from "react";

import { PaperStatusBadge } from "@/components/papers/paper-status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { registerPaper, type Registered } from "@/lib/ai";
import { capture } from "@/lib/analytics";
import { createClient } from "@/lib/supabase/client";
import { checkFileBasics, prepareUpload, uploadFormSchema } from "@/lib/upload";

type Errors = Partial<Record<"file" | "year" | "examType" | "form", string>>;
type Phase = "idle" | "checking" | "uploading" | "registering";

const selectClass =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

const PHASE_LABEL: Record<Phase, string> = {
  idle: "Upload paper",
  checking: "Checking file…",
  uploading: "Uploading…",
  registering: "Saving…",
};

/** True when Supabase Storage says the object already exists (same file uploaded before). */
function alreadyExists(error: { message?: string; statusCode?: string } | null): boolean {
  if (!error) return false;
  return error.statusCode === "409" || /already exists|duplicate/i.test(error.message ?? "");
}

export function UploadForm({ subjectId }: { subjectId: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [examType, setExamType] = useState("regular");
  const [share, setShare] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<Registered | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: Errors = {};
    const fileError = checkFileBasics(file);
    if (fileError) found.file = fileError;
    const fields = uploadFormSchema.safeParse({ year, examType, share });
    if (!fields.success) {
      for (const issue of fields.error.issues) {
        const key = issue.path[0] as "year" | "examType";
        found[key] ??= issue.message;
      }
    }
    setErrors(found);
    if (Object.keys(found).length > 0 || !file || !fields.success) return;

    try {
      setPhase("checking");
      const prepared = await prepareUpload(file, subjectId);
      if (typeof prepared === "string") {
        setErrors({ file: prepared });
        return;
      }

      setPhase("uploading");
      const supabase = createClient();
      const { error } = await supabase.storage
        .from("papers")
        .upload(prepared.path, file, { contentType: prepared.contentType, upsert: false });
      if (error && !alreadyExists(error)) {
        setErrors({ form: `Upload failed: ${error.message}` });
        return;
      }

      setPhase("registering");
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setErrors({ form: "Your login expired. Log in again." });
        return;
      }
      const registered = await registerPaper(token, {
        subject_id: subjectId,
        year: fields.data.year,
        exam_type: fields.data.examType,
        share: fields.data.share,
        file_path: prepared.path,
      });
      setResult(registered);
      void capture("paper_uploaded", data.session?.user.id ?? "", {
        duplicate: registered.duplicate,
        kind: prepared.kind,
      });
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : "Something went wrong" });
    } finally {
      setPhase("idle");
    }
  }

  if (result) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border p-4">
        <p className="text-sm font-medium">
          {result.duplicate
            ? "We already had this paper, so we linked it to you instead of storing it twice."
            : "Paper uploaded. We'll read the questions from it next."}
        </p>
        <PaperStatusBadge paperId={result.paper_id} initialStatus={result.status} />
        <Button type="button" variant="outline" onClick={() => setResult(null)}>
          Upload another paper
        </Button>
      </div>
    );
  }

  const busy = phase !== "idle";
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="file">Question paper (PDF, JPG or PNG, up to 15 MB)</Label>
        <Input
          id="file"
          type="file"
          accept="application/pdf,image/jpeg,image/png"
          aria-invalid={Boolean(errors.file)}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        {errors.file && <p role="alert" className="text-xs text-destructive">{errors.file}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="year">Exam year</Label>
          <Input
            id="year"
            inputMode="numeric"
            value={year}
            aria-invalid={Boolean(errors.year)}
            onChange={(e) => setYear(e.target.value)}
          />
          {errors.year && <p role="alert" className="text-xs text-destructive">{errors.year}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="examType">Exam type</Label>
          <select
            id="examType"
            className={selectClass}
            value={examType}
            aria-invalid={Boolean(errors.examType)}
            onChange={(e) => setExamType(e.target.value)}
          >
            <option value="regular">Regular</option>
            <option value="makeup">Makeup / supplementary</option>
            <option value="model">Model paper</option>
          </select>
          {errors.examType && (
            <p role="alert" className="text-xs text-destructive">{errors.examType}</p>
          )}
        </div>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4"
          checked={share}
          onChange={(e) => setShare(e.target.checked)}
        />
        <span>
          Share with my course
          <span className="block text-xs text-muted-foreground">
            Other students of this subject at your university can use it for their analysis.
          </span>
        </span>
      </label>

      <p className="text-xs text-muted-foreground">
        Only upload question papers. Don&apos;t upload textbook pages or paid material.
      </p>
      {errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}
      <Button type="submit" size="lg" disabled={busy}>
        {PHASE_LABEL[phase]}
      </Button>
    </form>
  );
}
