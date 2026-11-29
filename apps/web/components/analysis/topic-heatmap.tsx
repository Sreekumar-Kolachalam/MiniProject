"use client";

import { useState } from "react";

import { heatColor, heatTextClass, matrixMax, type Analysis } from "@/lib/analysis";

const DEFAULT_ROWS = 15;

/** Topics x papers: darker blue = more marks in that paper (each OR choice counted once). */
export function TopicHeatmap({ analysis }: { analysis: Analysis }) {
  const [showAll, setShowAll] = useState(false);
  const max = matrixMax(analysis.matrix);
  const asked = analysis.topics.filter((t) => t.papers > 0);
  const rows = showAll ? analysis.topics : asked.slice(0, DEFAULT_ROWS);
  const papers = analysis.papers;

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full border-separate border-spacing-0.5 text-xs">
          <caption className="sr-only">
            Marks per topic in each past paper. Darker cells mean more marks.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 bg-background p-2 text-left font-medium">
                Topic
              </th>
              {papers.map((p) => (
                <th key={p.id} scope="col" className="p-1 text-center font-normal text-muted-foreground">
                  {p.label}
                </th>
              ))}
              <th scope="col" className="p-1 text-right font-medium">
                Avg
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.topic_id}>
                <th scope="row" className="sticky left-0 max-w-48 bg-background p-2 text-left font-normal">
                  <span className="line-clamp-2">{t.name}</span>
                  <span className="text-muted-foreground"> · U{t.unit_no}</span>
                </th>
                {papers.map((p) => {
                  const marks = analysis.matrix[t.topic_id]?.[p.id] ?? 0;
                  const color = heatColor(marks, max);
                  const label = `${t.name}, ${p.label}: ${marks ? `${marks} marks` : "not asked"}`;
                  return (
                    <td
                      key={p.id}
                      title={label}
                      aria-label={label}
                      tabIndex={0}
                      className={`h-8 min-w-10 rounded-[4px] text-center tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring ${marks ? heatTextClass(color) : "text-muted-foreground"}`}
                      style={{ backgroundColor: color }}
                    >
                      {marks ? marks : "·"}
                    </td>
                  );
                })}
                <td className="p-1 text-right tabular-nums">{t.marks_per_paper}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Numbers are marks a student answers (each OR choice counted once). Avg = marks per paper.</span>
        {analysis.topics.length > rows.length || showAll ? (
          <button type="button" className="underline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? `Show top ${DEFAULT_ROWS}` : `Show all ${analysis.topics.length} topics`}
          </button>
        ) : null}
      </div>
    </div>
  );
}
