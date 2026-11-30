import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { defaultSelection } from "@/lib/my-subjects";
import { loadStudentSubjects } from "@/lib/my-subjects-server";
import { createClient } from "@/lib/supabase/server";

import { saveMySubjects } from "./actions";
import { SubjectsForm } from "./subjects-form";

export const metadata = { title: "Your subjects · StudyPilot" };

export default function MySubjectsPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 p-6 pt-10">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Step 2 of 2</p>
        <h1 className="text-2xl font-semibold tracking-tight">These are your subjects</h1>
        <p className="text-sm text-muted-foreground">
          We&apos;ve loaded your semester&apos;s subjects. Untick any you don&apos;t take and choose your elective.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your subjects…</p>}>
        <Loader />
      </Suspense>
    </main>
  );
}

async function Loader() {
  await connection();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/onboarding/subjects");
  const ctx = await loadStudentSubjects(supabase, userId);
  if (!ctx) redirect("/onboarding");

  if (ctx.offered.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-sm">
        <p className="font-medium">No subjects for {ctx.branch} semester {ctx.semester} yet.</p>
        <p className="mt-1 text-muted-foreground">We&apos;re adding semesters one by one. <Link href="/onboarding" className="underline">Change your semester</Link> or check back soon.</p>
      </div>
    );
  }
  const selected = ctx.chosen.length ? ctx.chosen.map((s) => s.id) : defaultSelection(ctx.offered);
  return <SubjectsForm offered={ctx.offered} selected={selected} action={saveMySubjects} />;
}
