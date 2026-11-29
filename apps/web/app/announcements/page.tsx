import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { AnnouncementCard } from "@/components/announcements/announcement-card";
import { PostForm } from "@/components/announcements/post-form";
import { loadAnnouncements } from "@/lib/announcements-server";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Announcements · StudyPilot" };

export default function AnnouncementsPage({ searchParams }: PageProps<"/announcements">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline">← Your subjects</Link>
      <h1 className="text-2xl font-semibold tracking-tight">Announcements</h1>
      <p className="text-sm text-muted-foreground">
        Deadlines shared by your class. A post counts once 3 classmates confirm it, or a class rep posts or approves it.
        Only those reach your plan.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Feed({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const subjectParam = (await searchParams).subject;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub ?? "";
  const { data: profile } = await supabase
    .from("profiles")
    .select("college_id, branch, semester, colleges(university_id)")
    .eq("id", userId)
    .maybeSingle();
  const college = Array.isArray(profile?.colleges) ? profile?.colleges[0] : profile?.colleges;
  if (!profile?.college_id || !college) {
    return <p className="text-sm">Finish <Link href="/onboarding" className="underline">setting up your college</Link> to see announcements.</p>;
  }
  const { data: subjects } = await supabase
    .from("subjects")
    .select("id, code")
    .eq("university_id", college.university_id)
    .eq("branch", profile.branch ?? "")
    .eq("semester", profile.semester ?? 0)
    .order("code");
  const subjectId = typeof subjectParam === "string" && subjects?.some((s) => s.id === subjectParam) ? subjectParam : undefined;
  const items = await loadAnnouncements(supabase, userId, subjectId);

  return (
    <>
      <PostForm collegeId={profile.college_id} subjects={subjects ?? []} />
      <nav aria-label="Filter by subject" className="flex flex-wrap gap-2 text-sm">
        <Link href="/announcements" className={!subjectId ? "font-semibold underline" : "underline"}>All</Link>
        {(subjects ?? []).map((s) => (
          <Link key={s.id} href={`/announcements?subject=${s.id}`} className={subjectId === s.id ? "font-semibold underline" : "underline"}>
            {s.code}
          </Link>
        ))}
      </nav>
      {items === null && <p role="alert" className="text-sm text-destructive">Couldn&apos;t load announcements. Refresh to try again.</p>}
      {items?.length === 0 && <p className="text-sm text-muted-foreground">Nothing posted yet.</p>}
      <ul className="flex flex-col gap-2">
        {(items ?? []).map((a) => <AnnouncementCard key={a.id} item={a} />)}
      </ul>
    </>
  );
}
