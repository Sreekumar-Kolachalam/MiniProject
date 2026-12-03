"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";

import { pageHref, pagesLabel } from "@/lib/plan-notes";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type SignUrl = (filePath: string) => Promise<string | null>;

/** A 5-minute link to the note file (the notes bucket only serves notes the student can read). */
const defaultSign: SignUrl = async (filePath) => {
  const { data } = await createClient().storage.from("notes").createSignedUrl(filePath, 300);
  return data?.signedUrl ?? null;
};

/** "Open pages 12–15": opens the chosen notes PDF at the first of these pages (#22). */
export function OpenPages({
  filePath,
  pages,
  prefix = "Read",
  compact = false,
  sign = defaultSign,
}: {
  filePath: string;
  pages: number[];
  prefix?: string;
  compact?: boolean;
  sign?: SignUrl;
}) {
  const [error, setError] = useState(false);
  const label = `${prefix} ${pagesLabel(pages)}`;

  async function open() {
    setError(false);
    // Open the tab first (browsers block pop-ups opened after an await), then point it at the PDF.
    const tab = window.open("", "_blank");
    const url = await sign(filePath);
    if (!url) {
      tab?.close();
      return setError(true);
    }
    const href = pageHref(url, Math.min(...pages));
    if (tab) tab.location.href = href;
    else window.location.href = href;
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void open()}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border hover:bg-muted",
          compact ? "px-2 py-0.5 text-xs" : "px-3 py-2 text-sm",
        )}
      >
        <ExternalLink className={compact ? "size-3" : "size-4"} aria-hidden />
        {label}
      </button>
      {error && <span role="alert" className="text-xs text-destructive">Couldn&apos;t open the PDF.</span>}
    </span>
  );
}
