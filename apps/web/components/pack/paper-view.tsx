import Link from "next/link";
import { Fragment } from "react";

import { questionMarks, type PaperModule } from "@/lib/pack";

/** A past paper rebuilt from its questions (#19): module by module, "OR" between the choices. */
export function PaperView({ modules }: { modules: PaperModule[] }) {
  if (modules.length === 0) return <p className="text-sm text-muted-foreground">This paper has no questions yet.</p>;
  return (
    <div className="flex flex-col gap-4">
      {modules.map((m, i) => (
        <section key={`${m.moduleNo}-${i}`} aria-label={m.moduleNo ? `Module ${m.moduleNo}` : "Questions"} className="flex flex-col gap-2 rounded-xl border bg-card p-4 print:break-inside-avoid print:border-0 print:p-0">
          <h2 className="text-center text-sm font-semibold uppercase tracking-wide">{m.moduleNo ? `Module ${m.moduleNo}` : "Questions"}</h2>
          {m.questions.map((g, j) => (
            <Fragment key={g.qNo}>
              {j > 0 && <p className="text-center text-sm font-semibold">OR</p>}
              <div className="flex flex-col gap-1.5">
                {g.parts.map((p, k) => (
                  <div key={p.id} className="grid grid-cols-[2.5rem_1.5rem_1fr_3.5rem] items-baseline gap-1 text-sm">
                    <span className="font-semibold">{k === 0 ? `Q.${g.qNo}` : ""}</span>
                    <span>{p.part ? `${p.part}.` : ""}</span>
                    <Link href={`/questions/${p.id}`} className="leading-snug hover:underline print:no-underline">
                      {p.text.trim() || <span className="text-muted-foreground italic">(text not readable in the scan)</span>}
                    </Link>
                    <span className="text-right tabular-nums text-muted-foreground">{p.marks !== null ? `${p.marks}` : ""}</span>
                  </div>
                ))}
                {g.parts.length > 1 && <p className="text-right text-xs text-muted-foreground">Total {questionMarks(g)} marks</p>}
              </div>
            </Fragment>
          ))}
        </section>
      ))}
    </div>
  );
}
