"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import type { DecideResult } from "./actions";

export type TeacherRequest = { user_id: string; name: string; college: string; created_at: string };

/** One waiting teacher request with Approve / Decline (change request #17). */
export function TeacherRow({
  request,
  decide,
}: {
  request: TeacherRequest;
  decide: (userId: string, approve: boolean) => Promise<DecideResult>;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(approve: boolean) {
    setBusy(true);
    setError(null);
    const result = await decide(request.user_id, approve);
    setBusy(false);
    if (result.ok) setDone(approve ? "Approved: they are now a teacher." : "Declined.");
    else setError(result.message);
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      <div>
        <p className="font-medium">{request.name}</p>
        <p className="text-xs text-muted-foreground">
          {request.college} · asked {new Date(request.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
        </p>
      </div>
      {done ? (
        <p role="status" className="text-sm">{done}</p>
      ) : (
        <div className="flex gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => void choose(true)}>Approve</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void choose(false)}>Decline</Button>
        </div>
      )}
      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
    </li>
  );
}
