import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { FeedbackButton } from "@/components/feedback/feedback-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Subject } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/server";

import { AiConnectionCheck } from "./ai-connection-check";
export const metadata = { title: "Dashboard · StudyPilot" };

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6">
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

  const { data: subjects, error } = await supabase
    .from("subjects")
    .select("id, university_id, code, name, scheme_year, branch, semester")
    .eq("university_id", college.university_id)
    .eq("branch", profile.branch)
    .eq("semester", profile.semester)
    .order("code");

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Your subjects</h1>
          <p className="text-sm text-muted-foreground">
            {college.name} · {profile.branch} · Semester {profile.semester}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/plan" className={buttonVariants({ variant: "outline", size: "sm" })}>
            My plan
          </Link>
          <Link href="/announcements" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Announcements
          </Link>
          <Link href="/search" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Search
          </Link>
          <Link href="/assistant" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Ask the college
          </Link>
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="ghost" size="sm">
            Log out
          </Button>
        </form>
        </div>
      </header>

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
      <ul className="grid gap-3 sm:grid-cols-2">
        {(subjects ?? []).map((s: Subject) => (
          <li key={s.id}>
            <Card>
              <CardHeader>
                <CardDescription className="font-mono">{s.code}</CardDescription>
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
