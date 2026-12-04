import { z } from "zod";

export type University = { id: string; name: string; short_name: string };
export type College = { id: string; university_id: string; name: string };
export type Program = { id: string; university_id: string; code: string; name: string };
export type Subject = {
  id: string;
  university_id: string;
  code: string;
  name: string;
  scheme_year: number;
  branch: string;
  semester: number;
  kind?: "core" | "elective";
  elective_group?: string | null;
};

export type OnboardingOptions = {
  universities: University[];
  colleges: College[];
  programs: Program[];
  subjects: Subject[];
};

export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const ACCOUNT_TYPES = ["student", "teacher"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

/** A VTU USN, e.g. 1RY22CS045: region, college, year, branch, roll number (#20). */
export const USN_PATTERN = /^[1-4][A-Z]{2}[0-9]{2}[A-Z]{2,3}[0-9]{3}$/;

/** "1ry 22 cs 045" -> "1RY22CS045". */
export function normaliseUsn(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

export const onboardingSchema = z.object({
  /** "teacher" asks an admin to approve a teacher account (change request #17). */
  accountType: z.enum(ACCOUNT_TYPES, { error: "Choose student or teacher" }).default("student"),
  universityId: z.guid("Choose your university"),
  collegeId: z.guid("Choose your college"),
  branch: z.string().trim().min(1, "Choose your branch"),
  semester: z.coerce
    .number({ error: "Choose your semester" })
    .int()
    .min(1, "Choose your semester")
    .max(8, "Choose your semester"),
  /** Optional (#20); students only. Personal data: owner-only table, never sent to an LLM. */
  usn: z
    .string()
    .default("")
    .transform(normaliseUsn)
    .refine((v) => v === "" || USN_PATTERN.test(v), "That isn't a VTU USN. It looks like 1RY22CS045."),
  /** Optional (#20): last semester's SGPA, from semester 2 on. */
  prevSgpa: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || (/^\d{1,2}(\.\d{1,2})?$/.test(v) && Number(v) <= 10), "SGPA is a number from 0 to 10, like 7.85.")
    .transform((v) => (v === "" ? null : Number(v))),
});

export type OnboardingInput = z.output<typeof onboardingSchema>;
export type OnboardingField = keyof OnboardingInput;
export type FieldErrors = Partial<Record<OnboardingField, string>>;

/** Validate raw form values; returns the clean values or one message per field. */
export function validateOnboarding(
  raw: Record<string, unknown>,
): { ok: true; data: OnboardingInput } | { ok: false; errors: FieldErrors } {
  const result = onboardingSchema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as OnboardingField;
    errors[field] ??= issue.message;
  }
  return { ok: false, errors };
}

/** Check the choices fit together (college and branch belong to the university). */
export function choicesConsistent(
  input: Pick<OnboardingInput, "universityId" | "collegeId" | "branch">,
  options: OnboardingOptions,
): boolean {
  const college = options.colleges.find((c) => c.id === input.collegeId);
  const program = options.programs.find(
    (p) => p.university_id === input.universityId && p.code === input.branch,
  );
  return Boolean(college && college.university_id === input.universityId && program);
}

/** Subjects for a university + branch + semester, sorted by code. */
export function subjectsFor(
  subjects: Subject[],
  universityId: string,
  branch: string,
  semester: number,
): Subject[] {
  return subjects
    .filter(
      (s) => s.university_id === universityId && s.branch === branch && s.semester === semester,
    )
    .sort((a, b) => a.code.localeCompare(b.code));
}
