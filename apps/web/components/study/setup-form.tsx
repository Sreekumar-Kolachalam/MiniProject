"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createPlan } from "@/lib/ai";
import { capture } from "@/lib/analytics";
import { CONFIDENCE_LABELS, validateSetup, type SetupErrors } from "@/lib/setup";
import { createClient } from "@/lib/supabase/client";

export type SetupUnit = { unitNo: number; title: string; topics: { id: string; name: string }[] };

type Props = {
  subjectId: string;
  units: SetupUnit[];
  initialExamDate: string;
  initialConfidence: Record<string, number>;
  /** Injected in tests. */
  save?: (input: SaveInput) => Promise<string | null>;
};

export type SaveInput = {
  subjectId: string;
  examDate: string;
  hoursPerDay: number;
  confidence: Record<string, number>;
};

/** Saves exam + confidence under RLS, then asks the AI service for a plan. Returns an error or null. */
async function saveAndPlan(input: SaveInput): Promise<string | null> {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) return "Your login expired. Log in again.";
  const userId = session.user.id;
  const exam = await supabase
    .from("exams")
    .upsert({ user_id: userId, subject_id: input.subjectId, exam_date: input.examDate }, { onConflict: "user_id,subject_id" });
  if (exam.error) return "Could not save the exam date.";
  const rows = Object.entries(input.confidence).map(([topic_id, score]) => ({ user_id: userId, topic_id, score }));
  const conf = await supabase.from("topic_confidence").upsert(rows, { onConflict: "user_id,topic_id" });
  if (conf.error) return "Could not save your confidence ratings.";
  await createPlan(session.access_token, input.hoursPerDay);
  void capture("plan_created", userId, { hours_per_day: input.hoursPerDay });
  return null;
}

export function SetupForm({ subjectId, units, initialExamDate, initialConfidence, save = saveAndPlan }: Props) {
  const router = useRouter();
  const [examDate, setExamDate] = useState(initialExamDate);
  const [hours, setHours] = useState("2");
  const [confidence, setConfidence] = useState<Record<string, number>>(() => {
    const all: Record<string, number> = {};
    for (const u of units) for (const t of u.topics) all[t.id] = initialConfidence[t.id] ?? 1;
    return all;
  });
  const [errors, setErrors] = useState<SetupErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateSetup({ examDate, hoursPerDay: hours });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    setMessage(null);
    try {
      const error = await save({ subjectId, examDate: result.examDate, hoursPerDay: result.hoursPerDay, confidence });
      if (error) setMessage(error);
      else router.push(`/study/${subjectId}`);
    } catch {
      setMessage("Could not make the plan right now. Try again in a minute.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="examDate">Exam date</Label>
          <Input
            id="examDate"
            type="date"
            value={examDate}
            aria-invalid={Boolean(errors.examDate)}
            onChange={(e) => setExamDate(e.target.value)}
          />
          {errors.examDate && <p role="alert" className="text-xs text-destructive">{errors.examDate}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="hours">Hours you can study a day</Label>
          <Input
            id="hours"
            inputMode="decimal"
            value={hours}
            aria-invalid={Boolean(errors.hoursPerDay)}
            onChange={(e) => setHours(e.target.value)}
          />
          {errors.hoursPerDay && <p role="alert" className="text-xs text-destructive">{errors.hoursPerDay}</p>}
        </div>
      </div>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-sm font-medium">How confident are you in each topic?</legend>
        <p className="text-xs text-muted-foreground">
          Leave a topic at 1 if you haven&apos;t studied it. Topics at 5 are skipped in the plan.
        </p>
        {units.map((u) => (
          <details key={u.unitNo} className="rounded-lg border p-3" open={u.unitNo === units[0]?.unitNo}>
            <summary className="cursor-pointer text-sm font-medium">
              Module {u.unitNo}: {u.title}
            </summary>
            <ul className="mt-3 flex flex-col gap-3">
              {u.topics.map((t) => {
                const id = `conf-${t.id}`;
                const value = confidence[t.id] ?? 1;
                return (
                  <li key={t.id} className="flex flex-col gap-1">
                    <label htmlFor={id} className="flex justify-between gap-2 text-sm">
                      <span>{t.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {value} · {CONFIDENCE_LABELS[value]}
                      </span>
                    </label>
                    <input
                      id={id}
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={value}
                      aria-valuetext={`${value}: ${CONFIDENCE_LABELS[value]}`}
                      onChange={(e) => setConfidence((c) => ({ ...c, [t.id]: Number(e.target.value) }))}
                      className="w-full accent-primary"
                    />
                  </li>
                );
              })}
            </ul>
          </details>
        ))}
      </fieldset>

      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      <Button type="submit" size="lg" disabled={saving}>
        {saving ? "Making your plan…" : "Make my plan"}
      </Button>
    </form>
  );
}
