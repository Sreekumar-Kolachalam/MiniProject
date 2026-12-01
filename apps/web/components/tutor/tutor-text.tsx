import { blocks } from "@/lib/tutor";

/** The tutor's reply: headings, paragraphs and the check question picked out. */
export function TutorText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed">
      {blocks(text).map((b, i) =>
        b.kind === "heading" ? (
          <h3 key={i} className="mt-1 font-semibold">{b.text}</h3>
        ) : b.kind === "check" ? (
          <p key={i} className="rounded-lg border-l-4 border-foreground bg-muted/50 px-3 py-2">
            <span className="font-medium">Check yourself: </span>{b.text}
          </p>
        ) : (
          <p key={i} className="whitespace-pre-line">{b.text}</p>
        ),
      )}
    </div>
  );
}
