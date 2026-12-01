"use client";

import { useState } from "react";
import { Sparkles, Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Markdown } from "@/components/markdown";
import { CoachFeedbackControls } from "@/components/coach-feedback";

interface CoachResult {
  headline: string;
  advice: string;
  remaining: { calories: number; protein_g: number };
  timeOfDay: string;
}

/** A few one-tap starters for the free-form coach. */
const QUICK_PROMPTS = [
  "I'm feeling peckish",
  "What should I eat next?",
  "Can I drink tonight?",
  "How am I doing this week?",
];

/**
 * Free-form "ask your coach" widget. Sends any prompt to /api/coach, which grounds
 * the reply in the time of day, today's macro headroom, the week's pacing, and the
 * active focus — then coaches on what to do (eat, skip, hydrate, move, etc.).
 */
export function CoachWidget() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<CoachResult | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(promptText: string) {
    const prompt = promptText.trim();
    if (!prompt || loading) return;
    setLoading(true);
    setError(null);
    setAsked(prompt);
    try {
      const now = new Date();
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          hour: now.getHours(),
          localTime: now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Couldn't reach the coach.");
        setResult(null);
      } else {
        setResult(json);
      }
    } catch {
      setError("Network error while reaching the coach.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="size-4 text-primary" />
          Ask your coach
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ask(input)}
            placeholder="e.g. I'm feeling peckish…"
            disabled={loading}
          />
          <Button
            onClick={() => ask(input)}
            disabled={loading || !input.trim()}
            size="icon"
            aria-label="Ask the coach"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </div>

        {/* One-tap starters */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => {
                setInput(q);
                ask(q);
              }}
              disabled={loading}
              className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        {loading && !result && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            Thinking…
          </p>
        )}

        {result && !loading && (
          <div className="space-y-2 rounded-lg border border-primary/20 bg-brand-soft p-3">
            {asked && <p className="text-xs italic text-muted-foreground">“{asked}”</p>}
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 shrink-0 text-primary" />
              <p className="text-sm font-semibold">{result.headline}</p>
            </div>
            <Markdown>{result.advice}</Markdown>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Chip>{result.timeOfDay}</Chip>
              <Chip>
                {result.remaining.calories > 0
                  ? `${result.remaining.calories} kcal to ceiling`
                  : result.remaining.calories < 0
                    ? `${Math.abs(result.remaining.calories)} kcal over`
                    : "calories on target"}
              </Chip>
              {result.remaining.protein_g > 0 && (
                <Chip>{result.remaining.protein_g}g protein to floor</Chip>
              )}
            </div>
            <div className="border-t border-primary/15 pt-2">
              <CoachFeedbackControls
                key={`${asked}:${result.advice}`}
                source="coach"
                headline={result.headline}
                suggestion={result.advice}
                context={asked ?? ""}
              />
            </div>
          </div>
        )}

        {!result && !loading && !error && (
          <p className="text-sm text-muted-foreground">
            Ask anything — your coach factors in the time, what you&apos;ve eaten, your week&apos;s
            pacing, and your focus to tell you what to do next.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border">
      {children}
    </span>
  );
}
