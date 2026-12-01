"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { replanPlan } from "@/lib/ai";
import { capture } from "@/lib/analytics";
import { sendCheckin, type CheckinResult } from "@/lib/learner";
import { KIND_LABEL, minutesLabel, missedTasks, nextDays, tasksOn, type PlanTask } from "@/lib/plan";
import { createClient } from "@/lib/supabase/client";

import { CheckinForm, type CheckinAnswer } from "./checkin-form";

type Props = {
  tasks: PlanTask[];
  today: string;
  planId: string;
  notes: string[];
  userId?: string;
  /** Injected in tests. */
  setDone?: (taskId: string, done: boolean) => Promise<boolean>;
  replan?: (planId: string) => Promise<void>;
  checkin?: (taskId: string, answer: CheckinAnswer) => Promise<CheckinResult>;
};

async function setDoneInDb(taskId: string, done: boolean): Promise<boolean> {
  const { error } = await createClient().from("plan_tasks").update({ done }).eq("id", taskId);
  return !error;
}

async function checkinWithSession(taskId: string, answer: CheckinAnswer): Promise<CheckinResult> {
  const { data } = await createClient().auth.getSession();
  return sendCheckin(data.session?.access_token ?? "", {
    task_id: taskId,
    actual_minutes: answer.actualMinutes,
    understanding: answer.understanding,
  });
}

async function replanWithSession(planId: string): Promise<void> {
  const { data } = await createClient().auth.getSession();
  await replanPlan(data.session?.access_token ?? "", planId);
}

export function PlanView({
  tasks: initial,
  today,
  planId,
  notes,
  userId = "",
  setDone = setDoneInDb,
  replan = replanWithSession,
  checkin = checkinWithSession,
}: Props) {
  const router = useRouter();
  const [tasks, setTasks] = useState(initial);
  const [view, setView] = useState<"today" | "week">("today");
  const [error, setError] = useState<string | null>(null);
  const [replanning, startReplan] = useTransition();
  const [checking, setChecking] = useState<string | null>(null); // task asking "how did it go?"
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const missed = missedTasks(tasks, today);
  const todays = tasksOn(tasks, today);

  function toggle(task: PlanTask) {
    if (task.done) return void save(task, false);
    setNotice(null);
    setChecking(checking === task.id ? null : task.id);
  }

  async function saveCheckin(task: PlanTask, answer: CheckinAnswer) {
    setSaving(true);
    setError(null);
    try {
      const result = await checkin(task.id, answer);
      setTasks((all) => all.map((t) => (t.id === task.id ? { ...t, done: true } : t)));
      setChecking(null);
      setNotice([result.message, result.pace_note && `Your pace: ${result.pace_note}.`].filter(Boolean).join(" "));
      void capture("task_done", userId, { kind: task.kind, minutes: task.minutes, checkin: true });
      router.refresh();
    } catch {
      setError("Couldn't save that. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function save(task: PlanTask, done: boolean) {
    setChecking(null);
    setTasks((all) => all.map((t) => (t.id === task.id ? { ...t, done } : t)));
    if (!(await setDone(task.id, done))) {
      setTasks((all) => all.map((t) => (t.id === task.id ? { ...t, done: !done } : t)));
      setError("Couldn't save that. Check your connection and try again.");
    } else if (done) {
      void capture("task_done", userId, { kind: task.kind, minutes: task.minutes });
    }
  }

  function doReplan() {
    setError(null);
    startReplan(async () => {
      try {
        await replan(planId);
        void capture("replan", userId, { missed: missed.length });
        router.refresh();
      } catch {
        setError("Couldn't replan right now. Try again in a minute.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {missed.length > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <span>You missed {missed.length} task{missed.length === 1 ? "" : "s"}. Replan to spread them over the coming days.</span>
          <Button type="button" size="sm" onClick={doReplan} disabled={replanning}>
            {replanning ? "Replanning…" : "Replan"}
          </Button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">{notice}</p>}

      <div role="tablist" aria-label="Plan view" className="flex gap-2">
        {(["today", "week"] as const).map((v) => (
          <Button key={v} type="button" role="tab" aria-selected={view === v} variant={view === v ? "default" : "outline"} size="sm" onClick={() => setView(v)}>
            {v === "today" ? "Today" : "Next 7 days"}
          </Button>
        ))}
      </div>

      {view === "today" ? (
        <TodayList
          tasks={todays}
          onToggle={toggle}
          checkinFor={(t) =>
            checking === t.id ? (
              <CheckinForm
                planned={t.minutes}
                askUnderstanding={Boolean(t.topic)}
                busy={saving}
                onSave={(answer) => void saveCheckin(t, answer)}
                onSkip={() => void save(t, true)}
              />
            ) : null
          }
        />
      ) : (
        <WeekGrid tasks={tasks} today={today} />
      )}

      {notes.length > 0 && (
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Plan notes ({notes.length})</summary>
          <ul className="mt-2 list-disc pl-5 text-muted-foreground">
            {notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

function TodayList({
  tasks,
  onToggle,
  checkinFor,
}: {
  tasks: PlanTask[];
  onToggle: (t: PlanTask) => void;
  checkinFor: (t: PlanTask) => React.ReactNode;
}) {
  if (tasks.length === 0) return <p className="text-sm text-muted-foreground">Nothing planned for today. 🎉</p>;
  const total = tasks.reduce((sum, t) => sum + t.minutes, 0);
  return (
    <section aria-label="Today's tasks" className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">{minutesLabel(total)} planned today</p>
      <ul className="flex flex-col gap-2">
        {tasks.map((t) => (
          <li key={t.id} className="rounded-lg border p-3">
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1 size-5" checked={t.done} onChange={() => onToggle(t)} />
              <span className="flex flex-col gap-0.5">
                <span className={`text-sm font-medium ${t.done ? "text-muted-foreground line-through" : ""}`}>
                  {KIND_LABEL[t.kind]}: {t.topic ?? `${t.subject} past papers`} · {minutesLabel(t.minutes)}
                </span>
                <span className="text-xs text-muted-foreground">{t.subject} · {t.reason}</span>
              </span>
            </label>
            {checkinFor(t)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function WeekGrid({ tasks, today }: { tasks: PlanTask[]; today: string }) {
  const days = nextDays(today);
  return (
    <section aria-label="Next 7 days" className="grid gap-2 sm:grid-cols-7">
      {days.map((day) => {
        const list = tasksOn(tasks, day);
        const total = list.reduce((s, t) => s + t.minutes, 0);
        const label = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
        return (
          <div key={day} className={`rounded-lg border p-2 text-xs ${day === today ? "border-primary" : ""}`}>
            <p className="font-medium">{label}{day === today ? " · today" : ""}</p>
            <p className="text-muted-foreground">{list.length ? minutesLabel(total) : "Free"}</p>
            <ul className="mt-1 flex flex-col gap-1">
              {list.slice(0, 4).map((t) => (
                <li key={t.id} className={t.done ? "text-muted-foreground line-through" : ""}>
                  {KIND_LABEL[t.kind]}: {t.topic ?? "past papers"}
                </li>
              ))}
              {list.length > 4 && <li className="text-muted-foreground">+{list.length - 4} more</li>}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
