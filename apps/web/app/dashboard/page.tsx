import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { FeedbackButton } from "@/components/feedback/feedback-button";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadStudentSubjects } from "@/lib/my-subjects-server";
import type { Subject } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/server";

import { AiConnectionCheck } from "./ai-connection-check";
import { DestinationTiles } from "./destination-tiles";

export const metadata = { title: "Dashboard · StudyPilot" };

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading your subjects…</p>}>
        <DashboardContent />
      </Suspense>
    </main>
  );
}

async function DashboardContent() {
  await connection(); // per-user data: always render at request time
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login?next=/dashboard");

  const { data: profile } = await supabase
    .from("profiles")
    .select("name, branch, semester, colleges(name, university_id)")
    .eq("id", userId)
    .maybeSingle();
  const college = Array.isArray(profile?.colleges) ? profile.colleges[0] : profile?.colleges;
  if (!profile || !college || !profile.branch || !profile.semester) redirect("/onboarding");

  // Each student's own subjects (change request #10); first visit -> pick them.
  const ctx = await loadStudentSubjects(supabase, userId);
  if (ctx && ctx.chosen.length === 0 && ctx.offered.length > 0) redirect("/onboarding/subjects");
  const subjects = ctx?.chosen ?? [];
  const error = ctx === null;

  return (
    <>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Your subjects</h1>
        <p className="text-sm text-muted-foreground">
          {college.name} · {profile.branch} · Semester {profile.semester}
        </p>
      </header>

      <DestinationTiles />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          Could not load your subjects. Refresh to try again.
        </p>
      )}
      {!error && (subjects ?? []).length === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>No subjects yet</CardTitle>
            <CardDescription>
              We haven&apos;t added subjects for this semester yet.{" "}
              <Link href="/onboarding" className="underline">
                Change your details
              </Link>
            </CardDescription>
          </CardHeader>
        </Card>
      )}
      <div className="-mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Subjects</h2>
        <Link href="/onboarding/subjects" className="text-sm text-muted-foreground underline">Change my subjects</Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {(subjects ?? []).map((s: Subject) => (
          <li key={s.id}>
            <Card>
              <CardHeader>
                <CardDescription className="flex items-center gap-2">
                  <span className="font-mono">{s.code}</span>
                  {s.kind === "elective" && <span className="rounded-full border px-2 text-[11px]">Elective</span>}
                </CardDescription>
                <CardTitle>{s.name}</CardTitle>
                <CardDescription>
                  {s.scheme_year} scheme
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/subjects/${s.id}`} className={buttonVariants({ size: "sm" })}>
                    Topics &amp; plan
                  </Link>
                  <Link
                    href={`/subjects/${s.id}/upload`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    Upload a paper
                  </Link>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <AiConnectionCheck />
      <div className="flex flex-wrap items-start justify-between gap-3 text-sm text-muted-foreground">
        <div className="flex flex-wrap gap-4">
          <Link href="/onboarding" className="underline">Change college, branch or semester</Link>
          <Link href="/settings" className="underline">Settings</Link>
          <Link href="/privacy" className="underline">Privacy</Link>
        </div>
        <FeedbackButton />
      </div>
    </>
  );
}
