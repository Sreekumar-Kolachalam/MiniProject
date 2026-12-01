"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

type Remove = (chatId: string) => Promise<boolean>;

const defaultRemove: Remove = async (chatId) => {
  const { error } = await createClient().from("tutor_chats").delete().eq("id", chatId);
  return !error;
};

/** Deletes one of the student's own chats (and its messages). Asks first. */
export function DeleteChat({ chatId, remove = defaultRemove }: { chatId: string; remove?: Remove }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(false);

  if (!confirming) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)}>
        <Trash2 className="size-4" aria-hidden /> Delete chat
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-2 text-sm">
      <span>{error ? "Couldn't delete. Try again?" : "Delete this chat for good?"}</span>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        onClick={async () => {
          if (await remove(chatId)) router.push("/tutor");
          else setError(true);
        }}
      >
        Delete
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>Cancel</Button>
    </div>
  );
}
