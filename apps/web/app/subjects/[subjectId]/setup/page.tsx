import { redirect } from "next/navigation";
import { Suspense } from "react";

/** Plan setup moved into "Study for exam" (change request #9); old links still work. */
export default function SetupPage({ params }: PageProps<"/subjects/[subjectId]/setup">) {
  return (
    <Suspense fallback={null}>
      <GoToStudySetup params={params} />
    </Suspense>
  );
}

async function GoToStudySetup({ params }: { params: Promise<{ subjectId: string }> }) {
  const { subjectId } = await params;
  redirect(`/study/${subjectId}/setup`);
  return null;
}
