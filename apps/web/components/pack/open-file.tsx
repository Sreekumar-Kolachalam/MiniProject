"use client";

import { Download } from "lucide-react";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

type SignUrl = (filePath: string) => Promise<string | null>;

/** A 5-minute link to a note file (the notes bucket only serves notes the student can read). */
const defaultSign: SignUrl = async (filePath) => {
  const { data } = await createClient().storage.from("notes").createSignedUrl(filePath, 300);
  return data?.signedUrl ?? null;
};

/** "Open": fetches the file only when tapped (#19), so the pack itself downloads nothing big. */
export function OpenFile({ filePath, label = "Open", sign = defaultSign }: { filePath: string; label?: string; sign?: SignUrl }) {
  const [error, setError] = useState(false);

  async function open() {
    setError(false);
    // Open the tab first (browsers block pop-ups opened after an await), then point it at the file.
    const tab = window.open("", "_blank");
    const url = await sign(filePath);
    if (!url) {
      tab?.close();
      return setError(true);
    }
    if (tab) tab.location.href = url;
    else window.location.href = url;
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => void open()} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-muted">
        <Download className="size-4" aria-hidden /> {label}
      </button>
      {error && <span role="alert" className="text-xs text-destructive">Couldn&apos;t open the file.</span>}
    </span>
  );
}
