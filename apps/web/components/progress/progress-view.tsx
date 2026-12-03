"use client";

import { AlertTriangle, Minus, TrendingUp } from "lucide-react";
import { useState } from "react";

import {
  checkPoints,
  minutesPoints,
  pacePoints,
  summary,
  timeChange,
  topicSessions,
  TREND_TEXT,
  understandingPoints,
  type CheckinRow,
  type CheckRow,
  type Trend,
} from "@/lib/progress";

import { LineChart } from "./line-chart";

/** A student's progress over time (change request #16). Used by the student and by teachers. */
export function ProgressView({ checkins, checks, who = "you" }: { checkins: CheckinRow[]; checks: CheckRow[]; who?: string }) {
  const topics = topicSessions(checkins);
  const [topicId, setTopicId] = useState(topics[0]?.topicId ?? "");
  const topic = topics.find((t) => t.topicId === topicId) ?? topics[0];
  const s = summary(checkins);

  if (checkins.length === 0 && checks.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-sm">
        <p className="font-medium">No progress to show yet.</p>
        <p className="mt-1 text-muted-foreground">
          {who === "you"
            ? "When you tick a task in Study for exam, say how long it took and how well you understood it. Each check-in adds a point to these graphs."
            : "This student hasn't checked in after any study session yet."}
        </p>
      </div>
    );
  }

  const change = topic ? timeChange(topic.sessions) : null;
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Overall" value={<TrendLabel trend={s.trend} />} />
        <Stat label="Study sessions" value={s.sessions} />
        <Stat label="Hours studied" value={Math.round((s.minutes / 60) * 10) / 10} />
        <Stat label="Topics practised" value={s.topics} />
        <Stat label="Topics now faster" value={s.fasterTopics} />
      </dl>

      {topic && (
        <section aria-label="Time per topic" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Topic
              <select
                value={topic.topicId}
                onChange={(e) => setTopicId(e.target.value)}
                className="h-10 max-w-full rounded-lg border border-input bg-background px-3 font-normal"
              >
                {topics.map((t) => (
                  <option key={t.topicId} value={t.topicId}>
                    {t.subject ? `${t.subject} · ` : ""}{t.topic} ({t.sessions.length})
                  </option>
                ))}
              </select>
            </label>
            {change ? (
              <p className="text-sm">
                <span className="font-semibold">{change.text}</span>{" "}
                <span className="text-muted-foreground">(first session → latest)</span>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">One session so far: the next one shows the change.</p>
            )}
          </div>
          <LineChart title={`Minutes per session: ${topic.topic}`} points={minutesPoints(topic.sessions)} unit=" min" />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <LineChart
          title="Pace: time taken ÷ time planned"
          points={pacePoints(checkins)}
          unit="×"
          reference={{ value: 1, label: "as planned" }}
          emptyText="Check in after a session to see your pace."
        />
        <LineChart
          title="Understanding after each session (1–5)"
          points={understandingPoints(checkins)}
          min={1}
          max={5}
          emptyText="Rate how well you understood a topic when you check in."
        />
        <LineChart
          title="Quick-check scores"
          points={checkPoints(checks)}
          unit="%"
          max={100}
          emptyText="Use “Check yourself” on a topic page, or answer the AI tutor's check questions."
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Pace below 1× means a topic took less time than planned. Lower minutes for the same topic and higher
        understanding over time both show improvement. Everything here is worked out from check-ins; no AI is used.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** Status shown with an icon and words, never colour alone. */
export function TrendLabel({ trend }: { trend: Trend }) {
  const Icon = trend === "improving" ? TrendingUp : trend === "needs help" ? AlertTriangle : Minus;
  return (
    <span className="inline-flex items-center gap-1 text-base">
      <Icon className="size-4" aria-hidden />
      {TREND_TEXT[trend]}
    </span>
  );
}
