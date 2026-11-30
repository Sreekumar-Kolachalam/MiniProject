import type { SupabaseClient } from "@supabase/supabase-js";

import type { Subject } from "./onboarding";

const SUBJECT_COLUMNS = "id, university_id, code, name, scheme_year, branch, semester, kind, elective_group";

export type StudentContext = {
  universityId: string;
  branch: string;
  semester: number;
  offered: Subject[]; // everything offered for this branch + semester
  chosen: Subject[]; // the student's own list (empty until they pick)
};

/** The student's university/branch/semester, the subjects offered and the ones they chose. */
export async function loadStudentSubjects(supabase: SupabaseClient, userId: string): Promise<StudentContext | null> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("branch, semester, colleges(university_id)")
    .eq("id", userId)
    .maybeSingle();
  const college = Array.isArray(profile?.colleges) ? profile.colleges[0] : profile?.colleges;
  if (!profile?.branch || !profile.semester || !college) return null;

  const [offered, mine] = await Promise.all([
    supabase
      .from("subjects")
      .select(SUBJECT_COLUMNS)
      .eq("university_id", college.university_id)
      .eq("branch", profile.branch)
      .eq("semester", profile.semester)
      .order("code"),
    supabase.from("student_subjects").select("subject_id").eq("user_id", userId),
  ]);
  const chosenIds = new Set((mine.data ?? []).map((r) => r.subject_id as string));
  const list = (offered.data ?? []) as Subject[];
  return {
    universityId: college.university_id,
    branch: profile.branch,
    semester: profile.semester,
    offered: list,
    chosen: list.filter((s) => chosenIds.has(s.id)),
  };
}
