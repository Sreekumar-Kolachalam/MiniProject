"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { guessLabel, questionLabel, type QueueItem, type UnitGroup } from "@/lib/review";

import type { FixResult } from "./actions";

type Props = {
  item: QueueItem;
  units: UnitGroup[];
  save: (input: { questionId: string; topicId: string; keyword?: string }) => Promise<FixResult>;
};

const selectClass =
  "h-9 w-full rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function ReviewRow({ item, units, save }: Props) {
  const hintedUnit = units.find((u) => u.unitNo === item.module_no);
  const [topicId, setTopicId] = useState(item.topic_id ?? "");
  const [keyword, setKeyword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  function submit() {
    setMessage(null);
    startTransition(async () => {
      const result = await save({ questionId: item.question_id, topicId, keyword });
      if (result.ok) setSaved(true);
      else setMessage(result.message);
    });
  }

  if (saved) {
    return (
      <li className="rounded-lg border p-3 text-sm text-muted-foreground" role="status">
        Saved: {questionLabel(item)}
      </li>
    );
  }

  const fieldId = `topic-${item.question_id}`;
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">
        {questionLabel(item)} · Module {item.module_no ?? "?"} · {item.marks ?? "?"} marks ·{" "}
        {guessLabel(item)}
      </p>
      <p className="text-sm">{item.text}</p>
      <label htmlFor={fieldId} className="sr-only">
        Topic for {questionLabel(item)}
      </label>
      <select
        id={fieldId}
        className={selectClass}
        value={topicId}
        onChange={(e) => setTopicId(e.target.value)}
      >
        <option value="">Choose the topic…</option>
        {units.map((u) => (
          <optgroup
            key={u.unitId}
            label={`Module ${u.unitNo}: ${u.title}${u === hintedUnit ? " (as printed on the paper)" : ""}`}
          >
            {u.topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <div className="flex gap-2">
        <Input
          aria-label="Keyword to teach the tagger (optional)"
          placeholder="Optional: keyword for this topic, e.g. putnam"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        <Button type="button" onClick={submit} disabled={pending || !topicId}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
      {message && (
        <p role="alert" className="text-xs text-destructive">
          {message}
        </p>
      )}
    </li>
  );
}
