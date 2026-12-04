import { BookOpenText } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { answerPassage, keyWords, markKeyWords, pagesLabel, type PlanNote } from "@/lib/plan-notes";

import { OpenPages } from "./open-pages";

export type AnswerPage = { pageNo: number; text: string };

/** The text with its key words highlighted. */
function Marked({ text, words }: { text: string; words: string[] }) {
  return (
    <>
      {markKeyWords(text, words).map((p, i) =>
        p.key ? <mark key={i} className="rounded-sm bg-yellow-200/70 px-0.5 text-foreground dark:bg-yellow-500/30">{p.text}</mark> : p.text,
      )}
    </>
  );
}

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-labelledby="from-notes-title" className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <h2 id="from-notes-title" className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <BookOpenText className="size-4" aria-hidden /> {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * The answer to a past question from the notes PDF the student picked for their plan: the
 * passage of the best-matching page (key-word matching, no AI) and a link to that page.
 */
export function FromYourNotes({
  subjectId,
  question,
  note,
  pages,
  topicPages,
  children,
}: {
  subjectId: string;
  question: string;
  /** the PDF chosen for this subject's plan, if any */
  note: PlanNote | null;
  /** the pages that answer the question, best first */
  pages: AnswerPage[];
  /** the pages that cover the question's topic, when no page answers it closely */
  topicPages: number[];
  /** extra actions, e.g. the opt-in AI answer */
  children?: ReactNode;
}) {
  if (!note) {
    return (
      <Shell title="From your notes">
        <p className="text-sm">Pick a notes PDF for this subject&apos;s plan and the answer from your notes shows here.</p>
        <Link href={`/study/${subjectId}`} className={buttonVariants({ className: "w-fit" })}>Pick a notes PDF</Link>
      </Shell>
    );
  }
  const title = `From your notes · ${note.title}`;
  if (note.status !== "done") {
    return (
      <Shell title={title}>
        <p className="text-sm">{note.status === "failed" ? "We couldn't read this PDF. Pick another one in your plan." : "Still reading your PDF. Check back in a minute."}</p>
      </Shell>
    );
  }
  const words = keyWords(question);
  const [best, ...more] = pages;
  if (!best) {
    return (
      <Shell title={title}>
        <p className="text-sm">
          {topicPages.length > 0
            ? `No page answers this question closely. Your notes cover its topic on ${pagesLabel(topicPages)}.`
            : "No page in your notes answers this question. Use another source for it."}
        </p>
        {topicPages.length > 0 && <OpenPages filePath={note.filePath} pages={topicPages} />}
        {children}
      </Shell>
    );
  }
  const passage = answerPassage(best.text, words);
  return (
    <Shell title={title}>
      <p className="text-xs text-muted-foreground">Page {best.pageNo}, the closest match to this question. Check it against the question before you learn it.</p>
      <blockquote className="whitespace-pre-line border-l-2 pl-3 text-sm leading-relaxed">
        <Marked text={passage} words={words} />
      </blockquote>
      {passage !== best.text.trim() && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground underline">Show the whole page</summary>
          <p className="mt-2 whitespace-pre-line leading-relaxed"><Marked text={best.text.trim()} words={words} /></p>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <OpenPages filePath={note.filePath} pages={[best.pageNo]} prefix="Open" />
        {more.length > 0 && <OpenPages filePath={note.filePath} pages={more.map((p) => p.pageNo)} prefix="Also see" />}
      </div>
      {children}
    </Shell>
  );
}
