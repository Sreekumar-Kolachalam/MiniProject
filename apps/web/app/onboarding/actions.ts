"use server";

import { redirect } from "next/navigation";

import { capture } from "@/lib/analytics";

import {
  choicesConsistent,
  validateOnboarding,
  type FieldErrors,
  type OnboardingOptions,
} from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/server";

export type OnboardingState = { errors?: FieldErrors; message?: string };

export async function saveOnboarding(
  _prev: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const result = validateOnboarding(Object.fromEntries(formData));
  if (!result.ok) return { errors: result.errors };
  const input = result.data;

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/onboarding");

  const [colleges, programs] = await Promise.all([
    supabase.from("colleges").select("id, university_id, name").eq("id", input.collegeId),
    supabase
      .from("programs")
      .select("id, university_id, code, name")
      .eq("university_id", input.universityId)
      .eq("code", input.branch),
  ]);
  const options: OnboardingOptions = {
    universities: [],
    colleges: colleges.data ?? [],
    programs: programs.data ?? [],
    subjects: [],
  };
  if (!choicesConsistent(input, options)) {
    return { message: "Those choices don't match. Please pick them again." };
  }

  // RLS: users can only update their own row, and only these columns.
  const { error } = await supabase
    .from("profiles")
    .update({ college_id: input.collegeId, branch: input.branch, semester: input.semester })
    .eq("id", userId);
  if (error) return { message: "Could not save your details. Please try again." };

  // Change request #17: "Teacher" asks an admin; "Student" withdraws a request still waiting.
  const { data: request } = await supabase
    .from("teacher_requests")
    .select("status")
    .eq("user_id", userId)
    .maybeSingle();
  if (input.accountType === "teacher" && !request) {
    const { error: requestError } = await supabase.from("teacher_requests").insert({ user_id: userId });
    if (requestError) return { message: "Saved, but the teacher request could not be sent. Try again." };
  } else if (input.accountType === "student" && request && request.status !== "approved") {
    await supabase.from("teacher_requests").delete().eq("user_id", userId);
  }

  await capture("onboarding_done", userId, { semester: input.semester });
  redirect("/onboarding/subjects"); // step 2: the student's own subjects (change request #10)
}
