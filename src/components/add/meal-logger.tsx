"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  ImagePlus,
  Loader2,
  MapPin,
  MessageCircle,
  Send,
  Sparkles,
  X,
  Check,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  analyzeMealImage,
  refineMealAnalysis,
  saveLog,
  type RefineTurn,
} from "@/app/actions/meals";
import { MACROS } from "@/lib/macros";
import { MEAL_TYPES, type MealAnalysis, type MealType } from "@/lib/types";
import { fileToResizedDataUrl } from "@/lib/image";
import { cn, toDateTimeLocalValue } from "@/lib/utils";

type Phase = "input" | "analyzing" | "confirm";

interface Draft extends MealAnalysis {
  location: string;
}

export function MealLogger({ aiEnabled }: { aiEnabled: boolean }) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>("input");
  const [image, setImage] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, startTransition] = useTransition();
  // Captured the moment the page opens; user can override before saving.
  const [loggedAt, setLoggedAt] = useState(() =>
    toDateTimeLocalValue(new Date()),
  );
  // "Challenge the AI" review conversation.
  const [challenge, setChallenge] = useState("");
  const [chat, setChat] = useState<RefineTurn[]>([]);
  const [refining, startRefine] = useTransition();

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await fileToResizedDataUrl(file);
      setImage(dataUrl);
    } catch {
      setError("Couldn't read that image. Try a different photo.");
    }
  }

  function analyze() {
    setError(null);
    if (!image && !notes.trim()) {
      setError("Add a photo or a short description to analyze.");
      return;
    }
    setPhase("analyzing");
    setChat([]);
    startTransition(async () => {
      const res = await analyzeMealImage(image, notes);
      if (res.ok && res.data) {
        setDraft({ ...res.data, location });
        setPhase("confirm");
      } else {
        setError(res.error ?? "Analysis failed.");
        setPhase("input");
      }
    });
  }

  function challengeAI() {
    if (!draft) return;
    const message = challenge.trim();
    if (!message) return;
    setError(null);
    const historySnapshot = chat;
    setChat((c) => [...c, { role: "user", text: message }]);
    setChallenge("");
    startRefine(async () => {
      const res = await refineMealAnalysis({
        current: {
          meal_type: draft.meal_type,
          description: draft.description,
          calories: draft.calories,
          protein_g: draft.protein_g,
          carbs_g: draft.carbs_g,
          fats_g: draft.fats_g,
          cholesterol_mg: draft.cholesterol_mg,
        },
        message,
        userNotes: notes,
        base64Image: image,
        history: historySnapshot,
      });
      if (res.ok && res.data) {
        const { reply, ...estimate } = res.data;
        setDraft((d) => (d ? { ...d, ...estimate } : d));
        setChat((c) => [...c, { role: "assistant", text: reply }]);
      } else {
        setError(res.error ?? "Couldn't refine the estimate.");
      }
    });
  }

  function save() {
    if (!draft) return;
    setError(null);
    if (!loggedAt) {
      setError("Please set the date and time for this meal.");
      return;
    }
    startTransition(async () => {
      const res = await saveLog({
        meal_type: draft.meal_type,
        description: draft.description,
        calories: draft.calories,
        protein_g: draft.protein_g,
        carbs_g: draft.carbs_g,
        fats_g: draft.fats_g,
        cholesterol_mg: draft.cholesterol_mg,
        location: draft.location,
        timestamp: new Date(loggedAt).toISOString(),
      });
      if (res.ok) {
        router.push("/log");
        router.refresh();
      } else {
        setError(res.error ?? "Failed to save.");
      }
    });
  }

  function reset() {
    setPhase("input");
    setDraft(null);
    setError(null);
    setChat([]);
    setChallenge("");
  }

  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  }

  if (phase === "analyzing") {
    return <AnalyzingState image={image} />;
  }

  if (phase === "confirm" && draft) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2 rounded-lg bg-primary/5 p-3 text-sm">
          <Sparkles className="size-4 shrink-0 text-primary" />
          <span>
            AI estimate ready — review and tweak anything before saving.
          </span>
        </div>

        {image && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={image}
            alt="Meal"
            className="h-40 w-full rounded-xl object-cover"
          />
        )}

        <div className="space-y-1.5">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            value={draft.description}
            onChange={(e) => updateDraft("description", e.target.value)}
            rows={2}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="logged_at">
            Date &amp; time <span className="text-destructive">*</span>
          </Label>
          <Input
            id="logged_at"
            type="datetime-local"
            required
            value={loggedAt}
            max={toDateTimeLocalValue(new Date())}
            onChange={(e) => setLoggedAt(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Defaults to now — adjust it if you&apos;re logging this meal late.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="meal_type">Meal type</Label>
            <Select
              id="meal_type"
              value={draft.meal_type}
              onChange={(e) =>
                updateDraft("meal_type", e.target.value as MealType)
              }
            >
              {MEAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="location">Location</Label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="location"
                value={draft.location}
                onChange={(e) => updateDraft("location", e.target.value)}
                placeholder="Optional"
                className="pl-9"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {MACROS.map((m) => (
            <div key={m.key} className="space-y-1.5">
              <Label htmlFor={m.key} className="flex items-center gap-1.5">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: m.color }}
                />
                {m.label}
                <span className="text-muted-foreground">({m.unit})</span>
              </Label>
              <Input
                id={m.key}
                type="number"
                inputMode="numeric"
                min={0}
                value={draft[m.key]}
                onChange={(e) =>
                  updateDraft(m.key, Number(e.target.value) || 0)
                }
              />
            </div>
          ))}
        </div>

        {/* Challenge / ask the AI before saving */}
        <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <MessageCircle className="size-4 text-primary" />
            Challenge or ask the AI
          </div>
          <p className="text-xs text-muted-foreground">
            Not convinced by the numbers? Push back or ask for detail — the AI will
            re-evaluate and update the estimate above.
          </p>

          {chat.length > 0 && (
            <div className="space-y-2">
              {chat.map((turn, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex",
                    turn.role === "user" ? "justify-end" : "justify-start",
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm",
                      turn.role === "user"
                        ? "bg-primary text-primary-foreground"
                        : "border bg-card",
                    )}
                  >
                    {turn.text}
                  </div>
                </div>
              ))}
              {refining && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" />
                    Re-evaluating…
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <Input
              value={challenge}
              onChange={(e) => setChallenge(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  challengeAI();
                }
              }}
              placeholder="e.g. That seems high — it was a small portion"
              disabled={refining || pending}
            />
            <Button
              type="button"
              onClick={challengeAI}
              disabled={refining || pending || !challenge.trim()}
              size="icon"
              aria-label="Send to the AI"
            >
              {refining ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
            </Button>
          </div>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            onClick={save}
            disabled={pending || refining}
            size="lg"
            className="flex-1"
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Check className="size-4" />
            )}
            Save meal
          </Button>
          <Button
            onClick={reset}
            variant="outline"
            size="lg"
            disabled={pending || refining}
          >
            <RotateCcw className="size-4" />
            Start over
          </Button>
        </div>
      </div>
    );
  }

  // input phase
  return (
    <div className="space-y-5">
      {!aiEnabled && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
          AI analysis is disabled. Set{" "}
          <code className="font-mono">OPENAI_API_KEY</code> to enable automatic
          estimates.
        </p>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {image ? (
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image}
            alt="Selected meal"
            className="h-56 w-full rounded-xl object-cover"
          />
          <button
            onClick={() => setImage(null)}
            aria-label="Remove image"
            className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/30 py-12 transition-colors hover:border-primary/50 hover:bg-primary/5"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Camera className="size-7" />
          </span>
          <div className="text-center">
            <p className="font-medium">Add a photo of your meal</p>
            <p className="text-sm text-muted-foreground">
              Tap to take a photo or choose from library
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
            <ImagePlus className="size-4" />
            Choose image
          </span>
        </button>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="notes">Notes (optional)</Label>
        <Textarea
          id="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Large bowl of chicken pho with extra herbs, no hoisin"
          rows={3}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="location-input">Location (optional)</Label>
        <div className="relative">
          <MapPin className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="location-input"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Where are you eating?"
            className="pl-9"
          />
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Button
        onClick={analyze}
        disabled={pending || !aiEnabled}
        size="lg"
        className="w-full"
      >
        <Sparkles className="size-4" />
        Analyze with AI
      </Button>
    </div>
  );
}

function AnalyzingState({ image }: { image: string | null }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-center gap-2 rounded-lg bg-primary/5 p-3 text-sm font-medium text-primary">
        <Loader2 className="size-4 animate-spin" />
        Analyzing your meal with AI…
      </div>
      {image && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={image}
          alt="Analyzing"
          className="h-40 w-full rounded-xl object-cover opacity-70"
        />
      )}
      <div className="space-y-3">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-10 w-full" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
