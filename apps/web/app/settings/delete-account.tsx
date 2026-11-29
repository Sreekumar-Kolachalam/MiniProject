"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAccount } from "@/lib/ai";
import { createClient } from "@/lib/supabase/client";

type Props = { remove?: () => Promise<void> };

async function removeWithSession(): Promise<void> {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  await deleteAccount(data.session?.access_token ?? "");
  await supabase.auth.signOut();
}

export function DeleteAccount({ remove = removeWithSession }: Props) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await remove();
      router.replace("/login?deleted=1");
    } catch {
      setError("Couldn't delete your account right now. Try again later.");
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-destructive/40 p-4" aria-labelledby="delete-title">
      <h2 id="delete-title" className="font-semibold">Delete my account</h2>
      <p className="text-sm text-muted-foreground">
        This permanently deletes your profile, plans, exam dates, confidence ratings and private papers.
        Papers you shared stay in the shared pool with your name removed. This cannot be undone.
      </p>
      <Label htmlFor="confirm-delete">Type DELETE to confirm</Label>
      <Input id="confirm-delete" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" variant="destructive" disabled={typed !== "DELETE" || busy} onClick={confirm}>
        {busy ? "Deleting…" : "Delete my account"}
      </Button>
    </section>
  );
}
