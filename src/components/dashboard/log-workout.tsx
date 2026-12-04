"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dumbbell, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { logWorkout } from "@/app/actions/workouts";
import { cn } from "@/lib/utils";
import { WORKOUT_TYPES, type Workout, type WorkoutType } from "@/lib/types";

/**
 * Compact "log a workout" control for the Home Today view. Pick a type (+ optional
 * note) and it's saved; the logged activity feeds the stage coach so it can prompt
 * refuelling. Shows today's workouts as chips.
 */
export function LogWorkout({ todaysWorkouts }: { todaysWorkouts: Workout[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(type: WorkoutType) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await logWorkout({ type, note: note.trim() || undefined });
        if (res.ok) {
          setOpen(false);
          setNote("");
          router.refresh();
        } else {
          setError(res.error ?? "Couldn't log the workout.");
        }
      } catch (err) {
        console.error("logWorkout failed", err);
        setError(err instanceof Error ? err.message : "Couldn't log the workout.");
      }
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          <Dumbbell className="size-4" />
          Log workout
        </Button>
        {todaysWorkouts.map((w) => (
          <span
            key={w.id}
            className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border"
            title={w.note || w.type}
          >
            <Dumbbell className="size-3" />
            {w.type}
          </span>
        ))}
      </div>

      {open && (
        <div className="space-y-2 rounded-lg border bg-background/60 p-2.5">
          <div className="flex flex-wrap gap-1.5">
            {WORKOUT_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => submit(t)}
                disabled={pending}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  "hover:bg-accent hover:text-foreground disabled:opacity-50",
                )}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note — e.g. 10k easy, leg day"
              disabled={pending}
              className="h-8 text-sm"
            />
            {pending && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
          </div>
          <p className="text-[11px] text-muted-foreground">
            <Plus className="mr-1 inline size-3" />
            Tap a type to log it (with the note).
          </p>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
      )}
    </div>
  );
}
