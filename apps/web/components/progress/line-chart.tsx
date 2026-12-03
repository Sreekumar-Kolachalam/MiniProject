"use client";

import { useEffect, useId, useRef, useState } from "react";

import type { Point } from "@/lib/progress";

/**
 * One series over time (change request #16), drawn in SVG: 2px line, 8px points, hairline
 * grid, the latest value labelled at the end, a tooltip on hover/focus, and the same numbers
 * as a table. Single series, so no legend: the title names it.
 */
export function LineChart({
  title,
  points,
  unit = "",
  min = 0,
  max,
  reference,
  emptyText = "Nothing to show yet.",
}: {
  title: string;
  points: Point[];
  unit?: string;
  min?: number;
  max?: number;
  /** A dashed-free guide line, e.g. pace 1 = "as planned". */
  reference?: { value: number; label: string };
  emptyText?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [width, setWidth] = useState(560);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  // Draw at the real width, so text and lines keep their size on any screen.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  if (points.length === 0) {
    return (
      <figure className="flex flex-col gap-2 rounded-xl border p-4">
        <figcaption className="text-sm font-semibold">{title}</figcaption>
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      </figure>
    );
  }

  const W = width;
  const H = 200;
  const pad = { left: 40, right: 56, top: 16, bottom: 28 };
  const values = points.map((p) => p.value);
  const top = Math.max(max ?? -Infinity, ...values, reference?.value ?? -Infinity);
  const lo = Math.min(min, ...values);
  const span = top - lo || 1;
  const x = (i: number) =>
    pad.left + (points.length === 1 ? (W - pad.left - pad.right) / 2 : (i * (W - pad.left - pad.right)) / (points.length - 1));
  const y = (v: number) => pad.top + (1 - (v - lo) / span) * (H - pad.top - pad.bottom);
  const ticks = [lo, lo + span / 2, top].map((t) => Math.round(t * 100) / 100);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  const fmt = (v: number) => `${v}${unit}`;
  const shown = active ?? null;

  return (
    <figure className="flex flex-col gap-2 rounded-xl border p-4">
      <figcaption id={`${id}-t`} className="text-sm font-semibold">{title}</figcaption>
      <div ref={box} className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full overflow-visible"
          role="img"
          aria-labelledby={`${id}-t`}
          aria-describedby={`${id}-d`}
          onMouseLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
              <text x={pad.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">
                {fmt(t)}
              </text>
            </g>
          ))}
          {reference && (
            <g>
              <line x1={pad.left} x2={W - pad.right} y1={y(reference.value)} y2={y(reference.value)} className="stroke-muted-foreground" strokeWidth={1} />
              <text x={W - pad.right + 4} y={y(reference.value)} dy="0.32em" className="fill-muted-foreground text-[11px]">
                {reference.label}
              </text>
            </g>
          )}
          {shown !== null && (
            <line x1={x(shown)} x2={x(shown)} y1={pad.top} y2={H - pad.bottom} className="stroke-muted-foreground" strokeWidth={1} />
          )}
          <path d={path} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-[#257de0] dark:stroke-[#338ced]" />
          {points.map((p, i) => (
            <g key={i}>
              <circle cx={x(i)} cy={y(p.value)} r={4} className="fill-[#257de0] stroke-background dark:fill-[#338ced]" strokeWidth={2} />
              <circle
                cx={x(i)}
                cy={y(p.value)}
                r={14}
                fill="transparent"
                tabIndex={0}
                aria-label={`${p.label}: ${p.detail ?? fmt(p.value)}`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            </g>
          ))}
          <text x={x(points.length - 1) + 8} y={y(last.value)} dy="0.32em" className="fill-foreground text-[12px] font-semibold">
            {fmt(last.value)}
          </text>
          {[0, points.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => (
            <text key={i} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
              {points[i].label}
            </text>
          ))}
        </svg>
        {shown !== null && (
          <div
            role="status"
            className="pointer-events-none absolute -translate-x-1/2 rounded-md border bg-popover px-2 py-1 text-xs shadow-sm"
            style={{ left: `${(x(shown) / W) * 100}%`, top: 0 }}
          >
            <span className="font-medium">{points[shown].label}</span> · {points[shown].detail ?? fmt(points[shown].value)}
          </div>
        )}
      </div>
      <details id={`${id}-d`} className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">Show as a table</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr><th className="font-medium">Date</th><th className="font-medium">Value</th></tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={i}><td>{p.label}</td><td>{p.detail ?? fmt(p.value)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
