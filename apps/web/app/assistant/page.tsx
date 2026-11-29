import Link from "next/link";

import { AssistantChat } from "./assistant-chat";

export const metadata = { title: "Ask the college · StudyPilot" };

export default function AssistantPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline">← Your subjects</Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Ask the college</h1>
        <p className="text-sm text-muted-foreground">
          Answers come only from your college&apos;s verified documents and trusted announcements, with the source and
          date. If it isn&apos;t in them, you&apos;ll get &ldquo;I don&apos;t know&rdquo; and who to ask.
        </p>
      </div>
      <AssistantChat />
    </main>
  );
}
