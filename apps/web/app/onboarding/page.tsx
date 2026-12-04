import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import type { OnboardingOptions } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/server";

import { saveOnboarding } from "./actions";
import { OnboardingForm } from "./onboarding-form";

export const metadata = { title: "Set up · StudyPilot" };

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-6 pt-12">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Step 1 of 2</p>
        <h1 className="text-2xl font-semibold tracking-tight">Tell us where you study</h1>
        <p className="text-sm text-muted-foreground">
          We use this to show your subjects and the right past papers.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <OnboardingLoader />
      </Suspense>
    </main>
  );
}

async function OnboardingLoader() {
  await connection(); // per-user data: always render at request time
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/onboarding");

  const [universities, colleges, programs, subjects, profile, request, usn, past] = await Promise.all([
    supabase.from("universities").select("id, name, short_name").order("name"),
    supabase.from("colleges").select("id, university_id, name").order("name"),
    supabase.from("programs").select("id, university_id, code, name").order("code"),
    supabase
      .from("subjects")
      .select("id, university_id, code, name, scheme_year, branch, semester"),
    supabase
      .from("profiles")
      .select("college_id, branch, semester, role, colleges(university_id)")
      .eq("id", userId)
      .maybeSingle(),
    supabase.from("teacher_requests").select("status").eq("user_id", userId).maybeSingle(),
    supabase.from("student_usns").select("usn").eq("user_id", userId).maybeSingle(),
    supabase.from("past_semesters").select("semester, sgpa").eq("user_id", userId),
  ]);
  const failed = [universities, colleges, programs, subjects].find((r) => r.error);
  if (failed) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Could not load colleges and subjects. Refresh to try again.
      </p>
    );
  }

  const options: OnboardingOptions = {
    universities: universities.data ?? [],
    colleges: colleges.data ?? [],
    programs: programs.data ?? [],
    subjects: subjects.data ?? [],
  };
  const p = profile.data;
  const college = p?.colleges as { university_id: string } | { university_id: string }[] | null;
  const universityId = Array.isArray(college) ? college[0]?.university_id : college?.university_id;

  return (
    <OnboardingForm
      options={options}
      action={saveOnboarding}
      initial={{
        accountType: p?.role === "faculty" || (request.data && request.data.status !== "declined") ? "teacher" : "student",
        universityId: universityId ?? "",
        collegeId: p?.college_id ?? "",
        branch: p?.branch ?? "",
        semester: p?.semester ? String(p.semester) : "",
        usn: usn.data?.usn ?? "",
        prevSgpa: lastSgpa(past.data ?? [], p?.semester ?? null),
      }}
    />
  );
}

/** The SGPA saved for the semester before the current one, as typed in the box ("" if none). */
function lastSgpa(rows: { semester: number; sgpa: number | string }[], semester: number | null): string {
  const row = semester ? rows.find((r) => r.semester === semester - 1) : undefined;
  return row ? String(Number(row.sgpa)) : "";
}
