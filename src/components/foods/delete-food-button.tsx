"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { removeSavedFood } from "@/app/actions/saved-foods";

export function DeleteFoodButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function onDelete() {
    if (!confirm("Delete this saved food?")) return;
    startTransition(async () => {
      // Surface both a rejected action (network/500 — would otherwise strand the
      // spinner) and an `ok: false` result, which used to refresh silently and
      // leave the row sitting there as if nothing had happened.
      try {
        const res = await removeSavedFood(id);
        if (!res.ok) {
          alert(res.error ?? "Couldn't delete the saved food. Please try again.");
          return;
        }
        router.refresh();
      } catch (err) {
        console.error("delete failed", err);
        alert(err instanceof Error ? err.message : "Couldn't delete the saved food.");
      }
    });
  }

  return (
    <button
      onClick={onDelete}
      disabled={pending}
      aria-label="Delete saved food"
      className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
    </button>
  );
}
