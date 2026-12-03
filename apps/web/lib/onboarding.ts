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
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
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
