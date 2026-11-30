"use server";

import { redirect } from "next/navigation";

import { checkSelection, selectionDiff } from "@/lib/my-subjects";
import { loadStudentSubjects } from "@/lib/my-subjects-server";
import { createClient } from "@/lib/supabase/server";

export type SubjectsState = { message?: string };

/** Save the student's subjects (change request #10). Electives come as one radio per group. */
export async function saveMySubjects(_prev: SubjectsState, formData: FormData): Promise<SubjectsState> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/onboarding/subjects");

  const ctx = await loadStudentSubjects(supabase, userId);
  if (!ctx) redirect("/onboarding");

  const picked = [
    ...formData.getAll("subject"),
    ...[...formData.entries()].filter(([k]) => k.startsWith("elective:")).map(([, v]) => v),
  ]
    .map(String)
    .filter((v) => v && v !== "none");
  const check = checkSelection(picked, ctx.offered);
  if (!check.ok) return { message: check.message };

  // RLS: students only add/remove their own rows, and only subjects of their university.
  const { add, remove } = selectionDiff(ctx.chosen.map((s) => s.id), check.ids);
  if (remove.length) {
    const { error } = await supabase.from("student_subjects").delete().eq("user_id", userId).in("subject_id", remove);
    if (error) return { message: "Could not save your subjects. Please try again." };
  }
  if (add.length) {
    const { error } = await supabase.from("student_subjects").insert(add.map((subject_id) => ({ subject_id })));
    if (error) return { message: "Could not save your subjects. Please try again." };
  }
  redirect("/dashboard");
}
