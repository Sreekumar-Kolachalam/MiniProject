import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { createClient } from "@/lib/supabase/server";

import { UploadForm } from "./upload-form";

export const metadata = { title: "Upload a paper · StudyPilot" };

export default function UploadPage({ params }: PageProps<"/subjects/[subjectId]/upload">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-6 pt-10">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline">
        ← Back to subjects
      </Link>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <UploadContent params={params} />
      </Suspense>
    </main>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function UploadContent({ params }: { params: Promise<{ subjectId: string }> }) {
  await connection();
  const { subjectId } = await params;
  if (!UUID.test(subjectId)) notFound();

  const supabase = await createClient();
  const { data: subject } = await supabase
    .from("subjects")
    .select("id, code, name")
    .eq("id", subjectId)
    .maybeSingle();
  if (!subject) notFound();

  return (
    <>
      <div className="space-y-1">
        <p className="font-mono text-sm text-muted-foreground">{subject.code}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Upload a past paper</h1>
        <p className="text-sm text-muted-foreground">{subject.name}</p>
      </div>
      <UploadForm subjectId={subject.id} />
    </>
  );
}
