"use client";

import { useEffect, useState } from "react";

import { getPaperStatus, isFinalStatus, type PaperStatus, type PaperStatusInfo } from "@/lib/ai";
import { createClient } from "@/lib/supabase/client";

const LABELS: Record<PaperStatus, string> = {
  queued: "Queued",
  processing: "Processing",
  done: "Done",
  failed: "Failed",
  review: "Needs review",
};

const STYLES: Record<PaperStatus, string> = {
  queued: "bg-muted text-muted-foreground",
  processing: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  done: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  failed: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  review: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
};

export const POLL_MS = 2000;

/** Reasons from the AI service, rewritten for the student who uploaded the paper. */
export function friendlyReason(reason: string): string {
  if (reason.startsWith("unreadable")) {
    return "We couldn't read this scan clearly. Please upload a sharper photo or PDF: good light, the whole page in view, no blur.";
  }
  if (reason === "needs OCR") {
    return "This looks like a scan. We'll read it once scanned-paper support is switched on.";
  }
  return reason;
}

type Props = {
  paperId: string;
  initialStatus?: PaperStatus;
  /** Injected in tests; defaults to the real AI service call. */
  load?: (paperId: string) => Promise<PaperStatusInfo>;
};

async function loadWithSession(paperId: string): Promise<PaperStatusInfo> {
  const { data } = await createClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("not logged in");
  return getPaperStatus(token, paperId);
}

/** Shows the paper's processing status and polls until it stops changing. */
export function PaperStatusBadge({ paperId, initialStatus = "queued", load = loadWithSession }: Props) {
  const [info, setInfo] = useState<{ status: PaperStatus; detail: string | null }>({
    status: initialStatus,
    detail: null,
  });
  const [lost, setLost] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      try {
        const next = await load(paperId);
        if (!active) return;
        setLost(false);
        setInfo({ status: next.status, detail: next.reason ?? next.job?.error ?? null });
        if (isFinalStatus(next.status)) return;
      } catch {
        if (active) setLost(true);
      }
      if (active) timer = setTimeout(poll, POLL_MS);
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [paperId, load]);

  return (
    <div className="flex flex-col gap-1" aria-live="polite">
      <span
        data-testid="paper-status"
        className={`inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STYLES[info.status]}`}
      >
        {LABELS[info.status]}
      </span>
      {info.detail && (info.status === "failed" || info.status === "review") && (
        <p className="text-xs text-muted-foreground">{friendlyReason(info.detail)}</p>
      )}
      {lost && <p className="text-xs text-muted-foreground">Reconnecting…</p>}
    </div>
  );
}
