"use client";

import { useActionState, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  ACCOUNT_TYPES,
  SEMESTERS,
  subjectsFor,
  validateOnboarding,
  type FieldErrors,
  type OnboardingField,
  type OnboardingOptions,
} from "@/lib/onboarding";

import type { OnboardingState } from "./actions";

type Values = Record<OnboardingField, string>;

type Props = {
  options: OnboardingOptions;
  initial?: Partial<Values>;
  action: (state: OnboardingState, formData: FormData) => Promise<OnboardingState>;
};

const selectClass =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:opacity-50";

export function OnboardingForm({ options, initial, action }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [values, setValues] = useState<Values>({
    accountType: initial?.accountType ?? "student",
    universityId: initial?.universityId ?? "",
    collegeId: initial?.collegeId ?? "",
    branch: initial?.branch ?? "",
    semester: initial?.semester ?? "",
    usn: initial?.usn ?? "",
    prevSgpa: initial?.prevSgpa ?? "",
  });
  const [clientErrors, setClientErrors] = useState<FieldErrors>({});
  const errors = { ...state.errors, ...clientErrors };

  const colleges = options.colleges.filter((c) => c.university_id === values.universityId);
  const programs = options.programs.filter((p) => p.university_id === values.universityId);
  const semester = Number(values.semester);
  const subjects =
    values.universityId && values.branch && semester
      ? subjectsFor(options.subjects, values.universityId, values.branch, semester)
      : [];

  function change(field: OnboardingField, value: string) {
    setClientErrors((e) => ({ ...e, [field]: undefined }));
    setValues((v) =>
      field === "universityId"
        ? { ...v, universityId: value, collegeId: "", branch: "" }
        : { ...v, [field]: value },
    );
  }

  function checkBeforeSubmit(event: FormEvent<HTMLFormElement>) {
    // Hidden fields (a teacher's USN, the SGPA in semester 1) are not sent, so don't check them.
    const student = values.accountType === "student";
    const result = validateOnboarding({
      ...values,
      usn: student ? values.usn : "",
      prevSgpa: student && semester > 1 ? values.prevSgpa : "",
    });
    if (!result.ok) {
      event.preventDefault();
      setClientErrors(result.errors);
    }
  }

  return (
    <form action={formAction} onSubmit={checkBeforeSubmit} noValidate className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">I am a</legend>
        <div className="grid grid-cols-2 gap-2">
          {ACCOUNT_TYPES.map((type) => (
            <label
              key={type}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-checked:border-foreground has-checked:bg-muted"
            >
              <input
                type="radio"
                name="accountType"
                value={type}
                checked={values.accountType === type}
                onChange={() => change("accountType", type)}
              />
              {type === "student" ? "Student" : "Teacher"}
            </label>
          ))}
        </div>
        {values.accountType === "teacher" && (
          <p className="text-xs text-muted-foreground">
            An admin checks teacher accounts. Until then you can use StudyPilot as a student; once
            approved, what you post is marked &quot;By teacher&quot; and confirmed straight away.
          </p>
        )}
      </fieldset>

      <Field id="universityId" label="University" error={errors.universityId}>
        <select
          id="universityId"
          name="universityId"
          className={selectClass}
          value={values.universityId}
          aria-invalid={Boolean(errors.universityId)}
          onChange={(e) => change("universityId", e.target.value)}
        >
          <option value="">Choose university</option>
          {options.universities.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.short_name})
            </option>
          ))}
        </select>
      </Field>

      <Field id="collegeId" label="College" error={errors.collegeId}>
        <select
          id="collegeId"
          name="collegeId"
          className={selectClass}
          value={values.collegeId}
          disabled={!values.universityId}
          aria-invalid={Boolean(errors.collegeId)}
          onChange={(e) => change("collegeId", e.target.value)}
        >
          <option value="">Choose college</option>
          {colleges.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field id="branch" label="Branch" error={errors.branch}>
          <select
            id="branch"
            name="branch"
            className={selectClass}
            value={values.branch}
            disabled={!values.universityId}
            aria-invalid={Boolean(errors.branch)}
            onChange={(e) => change("branch", e.target.value)}
          >
            <option value="">Choose branch</option>
            {programs.map((p) => (
              <option key={p.id} value={p.code}>
                {p.code}
              </option>
            ))}
          </select>
        </Field>

        <Field id="semester" label="Semester" error={errors.semester}>
          <select
            id="semester"
            name="semester"
            className={selectClass}
            value={values.semester}
            aria-invalid={Boolean(errors.semester)}
            onChange={(e) => change("semester", e.target.value)}
          >
            <option value="">Choose</option>
            {SEMESTERS.map((s) => (
              <option key={s} value={s}>
                Sem {s}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {subjects.length > 0 && (
        <section aria-label="Your subjects" className="rounded-lg border p-3 text-sm">
          <p className="mb-2 font-medium">Your subjects this semester</p>
          <ul className="space-y-1">
            {subjects.map((s) => (
              <li key={s.id}>
                <span className="font-mono">{s.code}</span> {s.name}
              </li>
            ))}
          </ul>
        </section>
      )}
      {values.semester && values.branch && subjects.length === 0 && (
        <p className="text-sm text-muted-foreground">
          We don&apos;t have subjects for this semester yet. You can still continue.
        </p>
      )}

      {values.accountType === "student" && (
        <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">Optional, you can skip these</legend>
          <Field id="usn" label="USN" error={errors.usn}>
            <input
              id="usn"
              name="usn"
              autoComplete="off"
              placeholder="e.g. 1RY22CS045"
              className={`${selectClass} uppercase placeholder:normal-case`}
              value={values.usn}
              aria-invalid={Boolean(errors.usn)}
              onChange={(e) => change("usn", e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Only you can see it. It is never sent to an AI.</p>
          </Field>
          {semester > 1 && (
            <Field id="prevSgpa" label={`Semester ${semester - 1} SGPA`} error={errors.prevSgpa}>
              <input
                id="prevSgpa"
                name="prevSgpa"
                inputMode="decimal"
                placeholder="e.g. 7.85"
                className={selectClass}
                value={values.prevSgpa}
                aria-invalid={Boolean(errors.prevSgpa)}
                onChange={(e) => change("prevSgpa", e.target.value)}
              />
              <p className="text-xs text-muted-foreground">Shapes your study plan: a lower SGPA gets more time and revision, a higher one a lighter plan.</p>
            </Field>
          )}
        </fieldset>
      )}

      {state.message && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Saving…" : "Save and continue"}
      </Button>
    </form>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
