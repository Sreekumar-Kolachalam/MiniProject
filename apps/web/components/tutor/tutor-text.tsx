import { blocks, spans, type Block } from "@/lib/tutor";

function Inline({ text }: { text: string }) {
  return (
    <>
      {spans(text).map((s, i) =>
        s.kind === "bold" ? <strong key={i}>{s.text}</strong>
        : s.kind === "italic" ? <em key={i}>{s.text}</em>
        : s.kind === "code" ? <code key={i} className="rounded bg-muted px-1 font-mono text-[0.9em]">{s.text}</code>
        : <span key={i}>{s.text}</span>,
      )}
    </>
  );
}

/** Groups bullet items into lists so they render as <ul>. */
function groups(list: Block[]): (Block | Block[])[] {
  const out: (Block | Block[])[] = [];
  for (const b of list) {
    const prev = out[out.length - 1];
    if (b.kind === "item" && Array.isArray(prev)) prev.push(b);
    else out.push(b.kind === "item" ? [b] : b);
  }
  return out;
}

/** The tutor's reply: headings, paragraphs, bullet lists, bold/italic, and the check question. */
export function TutorText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed">
      {groups(blocks(text)).map((b, i) =>
        Array.isArray(b) ? (
          <ul key={i} className="flex list-disc flex-col gap-1 pl-5">
            {b.map((item, j) => <li key={j}><Inline text={item.text} /></li>)}
          </ul>
        ) : b.kind === "heading" ? (
          <h3 key={i} className="mt-1 font-semibold"><Inline text={b.text} /></h3>
        ) : b.kind === "check" ? (
          <p key={i} className="rounded-lg border-l-4 border-foreground bg-muted/50 px-3 py-2">
            <span className="font-medium">Check yourself: </span><Inline text={b.text} />
          </p>
        ) : (
          <p key={i} className="whitespace-pre-line"><Inline text={b.text} /></p>
        ),
      )}
    </div>
  );
}
