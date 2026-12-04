"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  Loader2,
  MessageCircle,
  Send,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Markdown } from "@/components/markdown";
import { CoachFeedbackControls } from "@/components/coach-feedback";
import {
  discussGoal,
  applyPlanChange,
  type ChatTurn,
  type PlanChange,
} from "@/app/actions/plan";
import { MACROS } from "@/lib/macros";
import { formatGoalRange } from "@/lib/goals";
import { cn, formatNumber } from "@/lib/utils";
import type { Goals, WeeklyFocusMetric } from "@/lib/types";

function arrow(direction: WeeklyFocusMetric["direction"]): string {
  return direction === "at_most" ? "≤" : direction === "at_least" ? "≥" : "~";
}

function formatFocus(f: WeeklyFocusMetric): string {
  if (f.type === "none") return f.label || "Qualitative focus";
  return `${f.label} ${arrow(f.direction)} ${formatNumber(f.target)} ${f.unit}`.trim();
}

export function GoalChat({
  goals,
  currentFocus,
}: {
  goals: Goals;
  currentFocus: WeeklyFocusMetric | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [pending, startSend] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [change, setChange] = useState<PlanChange | null>(null);

  const [applying, startApply] = useTransition();
  const [applied, setApplied] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  function send() {
    const text = input.trim();
    if (!text || pending) return;
    const next: ChatTurn[] = [...chat, { role: "user", text }];
    setChat(next);
    setInput("");
    setError(null);
    setChange(null);
    setApplied(false);
    setApplyError(null);
    startSend(async () => {
      try {
        const res = await discussGoal({ messages: next });
        if (res.ok) {
          setChat((c) => [...c, { role: "assistant", text: res.reply ?? "" }]);
          if (res.change?.has_change) setChange(res.change);
        } else {
          setError(res.error ?? "Couldn't reach the coach.");
        }
      } catch (err) {
        console.error("discussGoal failed", err);
        setError(err instanceof Error ? err.message : "Couldn't reach the coach.");
      }
    });
  }

  function apply() {
    if (!change || applying) return;
    setApplyError(null);
    startApply(async () => {
      try {
        const res = await applyPlanChange(change);
        if (res.ok) {
          setApplied(true);
          setChange(null);
          setChat((c) => [
            ...c,
            { role: "assistant", text: "✅ Done — your plan is updated across the app." },
          ]);
          router.refresh();
        } else {
          setApplyError(res.error ?? "Couldn't apply the change.");
        }
      } catch (err) {
        console.error("applyPlanChange failed", err);
        setApplyError(err instanceof Error ? err.message : "Couldn't apply the change.");
      }
    });
  }

  return (
    <Card className="bg-brand-soft border-primary/20">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 p-5 text-left"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 font-semibold">
          <Sparkles className="size-4 text-primary" />
          Adjust my goal with AI
        </span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <CardContent className="space-y-3 pt-0">
          <p className="text-sm text-muted-foreground">
            Discuss your weekly focus target or your daily macros. When we agree, tap{" "}
            <span className="font-medium text-foreground">Apply</span> and it updates everywhere.
          </p>

          {/* Current plan at a glance */}
          <div className="rounded-lg border bg-background/60 p-3 text-xs text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">Focus:</span>{" "}
              {currentFocus ? formatFocus(currentFocus) : "none set yet"}
            </p>
          </div>

          {chat.length > 0 && (
            <div className="space-y-2">
              {chat.map((turn, i) => {
                if (turn.role === "user") {
                  return (
                    <div key={i} className="flex justify-end">
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">
                        {turn.text}
                      </div>
                    </div>
                  );
                }
                const prevUser = i > 0 && chat[i - 1].role === "user" ? chat[i - 1].text : "";
                return (
                  <div key={i} className="flex flex-col items-start gap-1">
                    <div className="max-w-[85%] rounded-lg border bg-card px-3 py-2 text-sm">
                      <Markdown>{turn.text}</Markdown>
                    </div>
                    <div className="pl-1">
                      <CoachFeedbackControls
                        key={`${i}:${turn.text.slice(0, 24)}`}
                        source="goal_chat"
                        suggestion={turn.text}
                        context={prevUser}
                      />
                    </div>
                  </div>
                );
              })}
              {pending && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" />
                    Thinking…
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Proposed change → Apply */}
          {change && (
            <ProposedChange
              change={change}
              goals={goals}
              currentFocus={currentFocus}
              onApply={apply}
              applying={applying}
              error={applyError}
            />
          )}

          {applied && !change && (
            <p className="text-sm font-medium text-primary">Plan updated.</p>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex items-center gap-2">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="e.g. Raise my protein goal to 150 g and track protein daily"
              disabled={pending || applying}
            />
            <Button
              type="button"
              onClick={send}
              disabled={pending || applying || !input.trim()}
              size="icon"
              aria-label="Send to the coach"
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </Button>
          </div>
          {chat.length === 0 && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <MessageCircle className="size-3.5" />
              Tip: you can change your weekly focus target or your macro goals.
            </p>
          )}
        </CardContent>
      )}
    </Card>
  );
}

function ProposedChange({
  change,
  goals,
  currentFocus,
  onApply,
  applying,
  error,
}: {
  change: PlanChange;
  goals: Goals;
  currentFocus: WeeklyFocusMetric | null;
  onApply: () => void;
  applying: boolean;
  error: string | null;
}) {
  const goalDiffs = change.goals
    ? MACROS.filter((m) => {
        const a = goals[m.key];
        const b = change.goals![m.key];
        return a.min !== b.min || a.max !== b.max;
      })
    : [];

  return (
    <div className="space-y-3 rounded-lg border border-primary/40 bg-background/70 p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Check className="size-4 text-primary" />
        Proposed change
      </p>
      {change.summary && <p className="text-sm text-muted-foreground">{change.summary}</p>}

      <ul className="space-y-1 text-sm">
        {change.focus_metric && (
          <li className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-muted-foreground">Focus:</span>
            {currentFocus && (
              <span className="text-muted-foreground line-through">{formatFocus(currentFocus)}</span>
            )}
            <span aria-hidden>→</span>
            <span className="font-medium">{formatFocus(change.focus_metric)}</span>
          </li>
        )}
        {goalDiffs.map((m) => (
          <li key={m.key} className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-muted-foreground">{m.label}:</span>
            <span className="text-muted-foreground line-through">
              {formatGoalRange(goals[m.key], m.unit)}
            </span>
            <span aria-hidden>→</span>
            <span className="font-medium">{formatGoalRange(change.goals![m.key], m.unit)}</span>
          </li>
        ))}
      </ul>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Button onClick={onApply} disabled={applying} size="sm">
        {applying ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
        Apply this change
      </Button>
    </div>
  );
}
