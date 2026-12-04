"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, Loader2, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { logCoachFeedback } from "@/app/actions/feedback";
import { cn } from "@/lib/utils";
import type { CoachFeedbackSource, CoachRating } from "@/lib/types";

const RATED_STORAGE_KEY = "rated-ai-feedback";

/** Small fast hash so we never store long suggestion text as a key. */
function hashKey(str: string): string {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function readRatedKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(RATED_STORAGE_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeRatedKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(RATED_STORAGE_KEY, JSON.stringify([...keys]));
  } catch {
    // localStorage can be unavailable (private mode) — non-fatal.
  }
}

/**
 * Inline 👍 / 👎 on an AI coach suggestion. 👍 submits immediately; 👎 reveals an
 * optional "why" box before submitting. Writes to the CoachFeedback sheet via
 * `logCoachFeedback`. Ratings are remembered in localStorage keyed by
 * `feedbackKey` (or a hash of source/context/suggestion) so an already-rated
 * suggestion doesn't prompt again after exiting and re-entering the app.
 */
export function CoachFeedbackControls({
  source,
  suggestion,
  headline,
  context,
  feedbackKey,
}: {
  source: CoachFeedbackSource;
  suggestion: string;
  headline?: string;
  context?: string;
  /** Stable identity for this suggestion — passed by parents when available. */
  feedbackKey?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<CoachRating | null>(null);
  const [showReason, setShowReason] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState<{ mounted: boolean; ratedKeys: Set<string> }>({
    mounted: false,
    ratedKeys: new Set(),
  });
  const { mounted, ratedKeys } = local;

  const key = feedbackKey ?? hashKey(`${source}\u0000${context ?? ""}\u0000${suggestion}`);

  // Load persisted ratings after mount (client-only) so hydration stays clean.
  useEffect(() => {
    setLocal({ mounted: true, ratedKeys: readRatedKeys() }); // eslint-disable-line react-hooks/set-state-in-effect -- one-time client-only init
  }, []);

  const alreadyRated = done != null || (mounted && ratedKeys.has(key));

  function submit(rating: CoachRating, why: string) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await logCoachFeedback({
          source,
          rating,
          suggestion,
          headline,
          reason: why,
          context,
        });
        if (res.ok) {
          const next = new Set(ratedKeys);
          next.add(key);
          setLocal({ mounted: true, ratedKeys: next });
          writeRatedKeys(next);
          setDone(rating);
          setShowReason(false);
        } else {
          setError(res.error ?? "Couldn't save your feedback.");
        }
      } catch (err) {
        console.error("logCoachFeedback failed", err);
        setError(err instanceof Error ? err.message : "Couldn't save your feedback.");
      }
    });
  }

  if (alreadyRated) {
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