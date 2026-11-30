import Link from "next/link";
import { Suspense } from "react";

import { AssistantChat } from "./assistant-chat";

export const metadata = { title: "Ask the college · StudyPilot" };

export default function AssistantPage({ searchParams }: PageProps<"/assistant">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline">← Your subjects</Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Ask the college</h1>
        <p className="text-sm text-muted-foreground">
          Answers come only from your college&apos;s verified documents and your class&apos;s announcements, with the
          source and date. Unconfirmed announcements are marked so you can double-check them. If it isn&apos;t in any of
          them, you&apos;ll get &ldquo;I don&apos;t know&rdquo; and who to ask.
        </p>
      </div>
      <Suspense fallback={<AssistantChat />}>
        <ChatWithQuestion searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ChatWithQuestion({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = (await searchParams).q;
  return <AssistantChat initialQuestion={typeof q === "string" ? q.slice(0, 300) : ""} />;
}
