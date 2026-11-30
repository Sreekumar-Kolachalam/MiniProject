import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Plus } from "lucide-react";

import { AnnouncementCard } from "@/components/announcements/announcement-card";
import { PostForm } from "@/components/announcements/post-form";
import { TabLinks } from "@/components/ui/tab-links";
import { loadStudentSubjects } from "@/lib/my-subjects-server";
import { loadAnnouncements } from "@/lib/announcements-server";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Announcements · StudyPilot" };

export default function AnnouncementsPage({ searchParams }: PageProps<"/announcements">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline">← Your subjects</Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Announcements from your class</h1>
        <p className="text-sm text-muted-foreground">
          Deadlines, tests, cancelled classes, events and notices shared by classmates. Press ↑ if a post is true and ↓ if
          it&apos;s false: 5 upvotes make it trusted (class reps&apos; posts are trusted straight away). Only trusted, dated
          posts reach your plan.
        </p>
      </div>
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
  // The student's own subjects (change request #10); before they pick, everything offered.
  const ctx = await loadStudentSubjects(supabase, userId);
  const subjects = ctx ? (ctx.chosen.length ? ctx.chosen : ctx.offered) : [];
  const subjectId = typeof subjectParam === "string" && subjects?.some((s) => s.id === subjectParam) ? subjectParam : undefined;
  const items = await loadAnnouncements(supabase, userId, subjectId);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabLinks
          label="Filter by subject"
          tabs={[
            { href: "/announcements", label: "All", active: !subjectId },
            ...(subjects ?? []).map((s) => ({ href: `/announcements?subject=${s.id}`, label: s.code, active: subjectId === s.id })),
          ]}
        />
        <details className="group w-full sm:w-auto [&[open]]:w-full">
          <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg bg-foreground px-3 text-sm font-medium text-background hover:bg-foreground/90 [&::-webkit-details-marker]:hidden">
            <Plus className="size-4 transition-transform group-open:rotate-45" aria-hidden />
            <span className="group-open:hidden">Post an update</span>
            <span className="hidden group-open:inline">Close</span>
          </summary>
          <div className="mt-3">
            <PostForm collegeId={profile.college_id} subjects={subjects ?? []} />
          </div>
        </details>
      </div>
      {items === null && <p role="alert" className="text-sm text-destructive">Couldn&apos;t load announcements. Refresh to try again.</p>}
      {items?.length === 0 && (
        <div className="rounded-xl border border-dashed p-8 text-center">
          <p className="font-medium">No announcements yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Heard about a test, a deadline or a cancelled class? Be the first to post it.</p>
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {(items ?? []).map((a) => <AnnouncementCard key={a.id} item={a} />)}
      </ul>
    </>
  );
}
