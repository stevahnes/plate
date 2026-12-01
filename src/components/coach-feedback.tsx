"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { logCoachFeedback } from "@/app/actions/feedback";
import { cn } from "@/lib/utils";
import type { CoachFeedbackSource, CoachRating } from "@/lib/types";

/**
 * Inline 👍 / 👎 on an AI coach suggestion. 👍 submits immediately; 👎 reveals an
 * optional "why" box before submitting. Writes to the CoachFeedback sheet via
 * `logCoachFeedback`. The parent should pass a `key` tied to the suggestion so a
 * new suggestion remounts this with a fresh state.
 */
export function CoachFeedbackControls({
  source,
  suggestion,
  headline,
  context,
}: {
  source: CoachFeedbackSource;
  suggestion: string;
  headline?: string;
  context?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<CoachRating | null>(null);
  const [showReason, setShowReason] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(rating: CoachRating, why: string) {
    setError(null);
    startTransition(async () => {
      const res = await logCoachFeedback({
        source,
        rating,
        suggestion,
        headline,
        reason: why,
        context,
      });
      if (res.ok) {
        setDone(rating);
        setShowReason(false);
      } else {
        setError(res.error ?? "Couldn't save your feedback.");
      }
    });
  }

  if (done) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Check className="size-3.5 text-primary" />
        Thanks for the feedback.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <span className="text-xs text-muted-foreground">Helpful?</span>
        <button
          type="button"
          onClick={() => submit("up", "")}
          disabled={pending}
          aria-label="Helpful"
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-primary disabled:opacity-50"
        >
          <ThumbsUp className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowReason((v) => !v)}
          disabled={pending}
          aria-label="Not helpful"
          aria-expanded={showReason}
          className={cn(
            "inline-flex size-7 items-center justify-center rounded-md transition-colors hover:bg-accent hover:text-destructive disabled:opacity-50",
            showReason ? "text-destructive" : "text-muted-foreground",
          )}
        >
          <ThumbsDown className="size-4" />
        </button>
        {pending && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
      </div>

      {showReason && (
        <div className="flex items-center gap-2">
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit("down", reason)}
            placeholder="What was off? (optional)"
            disabled={pending}
            className="h-8 text-sm"
          />
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => submit("down", reason)}>
            Send
          </Button>
        </div>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
