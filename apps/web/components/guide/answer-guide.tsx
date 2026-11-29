import { guideFor } from "@/lib/answer-guide";

/** "How to answer" box for a question (rule-based, see lib/answer-guide.ts). */
export function AnswerGuide({ question, marks, compact = false }: { question: string; marks: number | null; compact?: boolean }) {
  const guide = guideFor(question, marks);
  if (compact) {
    return <p className="text-xs text-muted-foreground">How to answer: {guide.steps.join(" → ")}</p>;
  }
  return (
    <section aria-label="How to answer" className="rounded-lg border bg-muted/40 p-3 text-sm">
      <p className="font-medium">How to answer · {guide.title}</p>
      <ol className="mt-1 list-decimal pl-5 text-muted-foreground">
        {guide.steps.map((s) => <li key={s}>{s}</li>)}
      </ol>
    </section>
  );
}
