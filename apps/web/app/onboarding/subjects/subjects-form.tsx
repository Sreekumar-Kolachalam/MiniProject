"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { electiveGroupLabel, groupSubjects } from "@/lib/my-subjects";
import type { Subject } from "@/lib/onboarding";

import type { SubjectsState } from "./actions";

type Props = {
  offered: Subject[];
  selected: string[];
  action: (prev: SubjectsState, formData: FormData) => Promise<SubjectsState>;
};

/** Core subjects ticked by default; pick at most one elective per group. Works without JS too. */
export function SubjectsForm({ offered, selected, action }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const { core, electives } = groupSubjects(offered);
  const isOn = (id: string) => selected.includes(id);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold">Your subjects</legend>
        {core.map((s) => (
          <label key={s.id} className="flex items-center gap-3 rounded-xl border bg-card p-3 has-[:checked]:border-foreground">
            <input type="checkbox" name="subject" value={s.id} defaultChecked={isOn(s.id)} className="size-4" />
            <span className="flex flex-col">
              <span className="font-medium">{s.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{s.code}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {electives.map(({ group, subjects }) => (
        <fieldset key={group} className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">{electiveGroupLabel(group)}</legend>
          <p className="mb-1 text-sm text-muted-foreground">Pick the one you take.</p>
          {subjects.map((s) => (
            <label key={s.id} className="flex items-center gap-3 rounded-xl border bg-card p-3 has-[:checked]:border-foreground">
              <input type="radio" name={`elective:${group}`} value={s.id} defaultChecked={isOn(s.id)} className="size-4" />
              <span className="flex flex-col">
                <span className="font-medium">{s.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{s.code}</span>
              </span>
            </label>
          ))}
          <label className="flex items-center gap-3 rounded-xl border border-dashed p-3 text-sm text-muted-foreground has-[:checked]:border-foreground">
            <input
              type="radio"
              name={`elective:${group}`}
              value="none"
              defaultChecked={!subjects.some((s) => isOn(s.id))}
              className="size-4"
            />
            Mine isn&apos;t listed yet
          </label>
        </fieldset>
      ))}

      {state.message && <p role="alert" className="text-sm text-destructive">{state.message}</p>}
      <Button type="submit" size="lg" disabled={pending}>{pending ? "Saving…" : "Save my subjects"}</Button>
    </form>
  );
}
