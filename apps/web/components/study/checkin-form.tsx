"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { minutesFor, TIME_CHOICES, UNDERSTANDING_LABELS } from "@/lib/learner";
import { minutesLabel } from "@/lib/plan";
import { cn } from "@/lib/utils";

export type CheckinAnswer = { actualMinutes: number; understanding: number | null };

/**
 * After ticking a task (change request #13): how long did it really take, and how well do you
 * understand it now? Both feed the learner model, which replans the rest.
 */
export function CheckinForm({
  planned,
  askUnderstanding,
  busy,
  onSave,
  onSkip,
}: {
  planned: number;
  askUnderstanding: boolean;
  busy: boolean;
  onSave: (answer: CheckinAnswer) => void;
  onSkip: () => void;
}) {
  const [minutes, setMinutes] = useState(planned);
  const [understanding, setUnderstanding] = useState<number | null>(null);

  const chip = (active: boolean) =>
    cn(
      "min-h-9 rounded-full border px-3 text-sm transition-colors",
      active ? "border-foreground bg-foreground text-background" : "hover:bg-muted",
    );

  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-lg border border-dashed p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ actualMinutes: minutes, understanding });
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">How long did it take? <span className="font-normal text-muted-foreground">(planned {minutesLabel(planned)})</span></legend>
        <div className="flex flex-wrap items-center gap-2">
          {TIME_CHOICES.map((c) => {
            const value = minutesFor(planned, c.factor);
            return (
              <button key={c.label} type="button" className={chip(minutes === value)} aria-pressed={minutes === value} onClick={() => setMinutes(value)}>
                {c.label}
              </button>
            );
          })}
          <label className="inline-flex items-center gap-1.5 text-sm">
            <input
              type="number"
              min={5}
              max={600}
              step={5}
              value={minutes}
              onChange={(e) => setMinutes(Math.min(600, Math.max(1, Number(e.target.value) || 1)))}
              className="h-9 w-20 rounded-lg border border-input bg-background px-2"
              aria-label="Minutes it took"
            />
            min
          </label>
        </div>
      </fieldset>

      {askUnderstanding && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">How well do you understand it now?</legend>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" className={chip(understanding === n)} aria-pressed={understanding === n} onClick={() => setUnderstanding(n)}>
                {n} · {UNDERSTANDING_LABELS[n]}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy}>{busy ? "Updating your plan…" : "Save & update my plan"}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onSkip} disabled={busy}>Just tick it</Button>
      </div>
      <p className="text-xs text-muted-foreground">Your answers adjust how much time and revision your plan gives each topic. Only you can see them.</p>
    </form>
  );
}
