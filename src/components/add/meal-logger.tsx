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
  Star,
  Wand2,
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
import { pinFrequent } from "@/app/actions/frequents";
import { Markdown } from "@/components/markdown";
import { MACROS } from "@/lib/macros";
import {
  MEAL_TYPES,
  type FrequentMeal,
  type MealAnalysis,
  type MealType,
} from "@/lib/types";
import { fileToResizedDataUrl } from "@/lib/image";
import { cn, formatNumber, mealTypeForHour, toDateTimeLocalValue } from "@/lib/utils";

type Phase = "input" | "analyzing" | "confirm";

interface Draft extends MealAnalysis {
  location: string;
}

const MAX_IMAGES = 5;

export function MealLogger({
  aiEnabled,
  frequent = [],
  recent = [],
}: {
  aiEnabled: boolean;
  frequent?: FrequentMeal[];
  recent?: FrequentMeal[];
}) {
  const router = useRouter();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>("input");
  const [images, setImages] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, startTransition] = useTransition();
  // Captured the moment the page opens; user can override before saving.
  const [loggedAt, setLoggedAt] = useState(() => toDateTimeLocalValue(new Date()));
  // Whether the user has explicitly chosen a meal type. Until they do, the meal
  // type auto-follows the logged time (Breakfast/Lunch/Dinner/Snack).
  const [mealTypeManual, setMealTypeManual] = useState(false);
  // "Challenge the AI" review conversation.
  const [challenge, setChallenge] = useState("");
  const [chat, setChat] = useState<RefineTurn[]>([]);
  const [refining, startRefine] = useTransition();
  // Frequent-meal "tweak" input (which card is open + its text).
  const [tweakingId, setTweakingId] = useState<string | null>(null);
  const [tweakText, setTweakText] = useState("");
  // "Pin as frequent" controls on the confirm screen.
  const [pinOpen, setPinOpen] = useState(false);
  const [pinName, setPinName] = useState("");
  const [pinned, setPinned] = useState(false);
  const [pinning, startPin] = useTransition();

  async function handleFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setError(null);
    const remaining = MAX_IMAGES - images.length;
    if (remaining <= 0) {
      setError(`You can attach up to ${MAX_IMAGES} photos.`);
      return;
    }
    const files = Array.from(list).slice(0, remaining);
    try {
      const urls = await Promise.all(files.map((f) => fileToResizedDataUrl(f)));
      setImages((prev) => [...prev, ...urls]);
    } catch {
      setError("Couldn't read one of those images. Try a different photo.");
    }
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index));
  }

  function analyze() {
    setError(null);
    if (images.length === 0 && !notes.trim()) {
      setError("Add at least one photo or a short description to analyze.");
      return;
    }
    setPhase("analyzing");
    setChat([]);
    startTransition(async () => {
      const res = await analyzeMealImage(images.map((data) => ({ data })), notes);
      if (res.ok && res.data) {
        // Drinks aren't time-based, so honor that AI call; otherwise let the
        // meal type follow the logged time until the user overrides it.
        const aiDrinks = res.data.meal_type === "Drinks";
        setMealTypeManual(aiDrinks);
        setDraft({
          ...res.data,
          meal_type: aiDrinks
            ? "Drinks"
            : mealTypeForHour(hourFromLocal(loggedAt) ?? new Date().getHours()),
          location,
        });
        setPhase("confirm");
      } else {
        setError(res.error ?? "Analysis failed.");
        setPhase("input");
      }
    });
  }

  // Builds a draft from a saved meal. Meal type follows the logged time (unless
  // it's a drink), matching the behavior after an AI analysis.
  function frequentToDraft(meal: FrequentMeal): Draft {
    const isDrinks = meal.meal_type === "Drinks";
    return {
      meal_type: isDrinks
        ? "Drinks"
        : mealTypeForHour(hourFromLocal(loggedAt) ?? new Date().getHours()),
      description: meal.description,
      calories: meal.calories,
      protein_g: meal.protein_g,
      carbs_g: meal.carbs_g,
      fats_g: meal.fats_g,
      cholesterol_mg: meal.cholesterol_mg,
      location: "",
    };
  }

  // Re-log a known meal with no AI call: prefill the draft and jump to confirm.
  function pickFrequent(meal: FrequentMeal) {
    setError(null);
    setImages([]);
    setChat([]);
    setTweakingId(null);
    setTweakText("");
    setMealTypeManual(meal.meal_type === "Drinks");
    setDraft(frequentToDraft(meal));
    setPhase("confirm");
  }

  // Re-log a known meal with a described change — a cheap text-only AI call
  // (no photo) via the refine pipeline in "modify" mode.
  function applyTweak(meal: FrequentMeal) {
    if (!aiEnabled) return;
    const message = tweakText.trim();
    if (!message) return;
    setError(null);
    const base = frequentToDraft(meal);
    setImages([]);
    setTweakingId(null);
    setTweakText("");
    setPhase("analyzing");
    startTransition(async () => {
      const res = await refineMealAnalysis({
        current: {
          meal_type: meal.meal_type,
          description: meal.description,
          calories: meal.calories,
          protein_g: meal.protein_g,
          carbs_g: meal.carbs_g,
          fats_g: meal.fats_g,
          cholesterol_mg: meal.cholesterol_mg,
        },
        message,
        mode: "modify",
        base64Images: [],
        history: [],
      });
      if (res.ok && res.data) {
        const { reply, ...estimate } = res.data;
        const drinks = estimate.meal_type === "Drinks" || meal.meal_type === "Drinks";
        setMealTypeManual(drinks);
        setDraft({ ...base, ...estimate, meal_type: drinks ? "Drinks" : base.meal_type });
        setChat([
          { role: "user", text: message },
          { role: "assistant", text: reply },
        ]);
      } else {
        setDraft(base);
        setError(res.error ?? "Couldn't apply that change.");
      }
      setPhase("confirm");
    });
  }

  function toggleTweak(id: string) {
    setError(null);
    setTweakingId((current) => (current === id ? null : id));
    setTweakText("");
  }

  function pin() {
    if (!draft) return;
    setError(null);
    startPin(async () => {
      const res = await pinFrequent({
        name: pinName.trim() || undefined,
        meal_type: draft.meal_type,
        description: draft.description,
        calories: draft.calories,
        protein_g: draft.protein_g,
        carbs_g: draft.carbs_g,
        fats_g: draft.fats_g,
        cholesterol_mg: draft.cholesterol_mg,
      });
      if (res.ok) {
        setPinned(true);
        setPinOpen(false);
      } else {
        setError(res.error ?? "Couldn't pin this meal.");
      }
    });
  }

  function renderFrequentCard(meal: FrequentMeal) {
    const open = tweakingId === meal.id;
    return (
      <div key={meal.id} className="rounded-xl border p-3">
        <button
          type="button"
          onClick={() => pickFrequent(meal)}
          className="w-full text-left"
        >
          <p className="line-clamp-2 font-medium leading-snug">
            {meal.name || meal.description}
          </p>
          {meal.name && (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
              {meal.description}
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            {formatNumber(meal.calories)} kcal · {formatNumber(meal.protein_g)}g protein
            {meal.source === "auto" && meal.occurrences > 0
              ? ` · ${meal.occurrences} days`
              : ""}
          </p>
        </button>

        {aiEnabled && (
          <div className="mt-2">
            {open ? (
              <div className="flex items-center gap-2">
                <Input
                  value={tweakText}
                  onChange={(e) => setTweakText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      applyTweak(meal);
                    }
                  }}
                  placeholder="e.g. swap broccoli for cauliflower"
                  autoFocus
                />
                <Button
                  type="button"
                  size="icon"
                  onClick={() => applyTweak(meal)}
                  disabled={!tweakText.trim()}
                  aria-label="Apply change with AI"
                >
                  <Wand2 className="size-4" />
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => toggleTweak(meal.id)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                <Wand2 className="size-3.5" />
                Log with a tweak
              </button>
            )}
          </div>
        )}
      </div>
    );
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
        base64Images: images.map((data) => ({ data })),
        history: historySnapshot,
        // No photo (e.g. a frequent-meal pick) → treat it as an edit/swap.
        mode: images.length === 0 ? "modify" : "review",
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
    setMealTypeManual(false);
    setTweakingId(null);
    setTweakText("");
    setPinOpen(false);
    setPinName("");
    setPinned(false);
  }

  // Keep the meal type in step with the logged time until the user picks one.
  function handleLoggedAtChange(value: string) {
    setLoggedAt(value);
    if (mealTypeManual || !value) return;
    const hour = hourFromLocal(value);
    if (hour !== null) updateDraft("meal_type", mealTypeForHour(hour));
  }

  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  }

  if (phase === "analyzing") {
    return <AnalyzingState images={images} />;
  }

  if (phase === "confirm" && draft) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2 rounded-lg bg-primary/5 p-3 text-sm">
          <Sparkles className="size-4 shrink-0 text-primary" />
          <span>AI estimate ready — review and tweak anything before saving.</span>
        </div>

        {images.length > 0 && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {images.map((img, i) => (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                key={i}
                src={img}
                alt={`Meal ${i + 1}`}
                className="h-24 w-24 shrink-0 rounded-lg object-cover"
              />
            ))}
          </div>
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
            onChange={(e) => handleLoggedAtChange(e.target.value)}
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
              onChange={(e) => {
                setMealTypeManual(true);
                updateDraft("meal_type", e.target.value as MealType);
              }}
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
                onChange={(e) => updateDraft(m.key, Number(e.target.value) || 0)}
              />
            </div>
          ))}
        </div>

        {/* Adjust the meal with the AI before saving */}
        {aiEnabled && (
        <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <MessageCircle className="size-4 text-primary" />
            Adjust this meal
          </div>
          <p className="text-xs text-muted-foreground">
            Swap an ingredient, change a portion, or push back on the numbers — the AI
            will re-estimate and update the values above. No photo needed.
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
                      "max-w-[85%] rounded-lg px-3 py-2 text-sm",
                      turn.role === "user"
                        ? "whitespace-pre-wrap bg-primary text-primary-foreground"
                        : "border bg-card",
                    )}
                  >
                    {turn.role === "user" ? turn.text : <Markdown>{turn.text}</Markdown>}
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
              placeholder="e.g. swap broccoli for cauliflower"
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
        )}

        {/* Pin this meal as a reusable frequent. */}
        <div className="rounded-xl border bg-muted/30 p-4">
          {pinned ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Check className="size-4 text-primary" />
              Pinned — it&apos;ll show up under Frequently consumed next time.
            </p>
          ) : pinOpen ? (
            <div className="space-y-2">
              <Label htmlFor="pin_name" className="flex items-center gap-2 text-sm font-medium">
                <Star className="size-4 text-primary" />
                Pin as frequent
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="pin_name"
                  value={pinName}
                  onChange={(e) => setPinName(e.target.value)}
                  placeholder="Optional name, e.g. My usual breakfast"
                  disabled={pinning}
                />
                <Button type="button" onClick={pin} disabled={pinning} aria-label="Confirm pin">
                  {pinning ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                  Pin
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPinOpen(true)}
              className="flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <Star className="size-4 text-primary" />
              Pin as frequent
            </button>
          )}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button onClick={save} disabled={pending || refining} size="lg" className="flex-1">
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
      {(frequent.length > 0 || recent.length > 0) && (
        <div className="space-y-4">
          {frequent.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <Star className="size-4 text-primary" />
                Frequently consumed
              </h2>
              <p className="text-xs text-muted-foreground">
                Re-log a regular meal instantly — no photo, no tokens. Tap to use, or
                tweak an ingredient.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {frequent.map((meal) => renderFrequentCard(meal))}
              </div>
            </section>
          )}
          {recent.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-muted-foreground">Recent</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {recent.map((meal) => renderFrequentCard(meal))}
              </div>
            </section>
          )}
          <div className="flex items-center gap-3 pt-1">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or log something new</span>
            <div className="h-px flex-1 bg-border" />
          </div>
        </div>
      )}

      {!aiEnabled && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
          AI analysis is disabled. Set{" "}
          <code className="font-mono">OPENAI_API_KEY</code> to enable automatic
          estimates.
        </p>
      )}

      {/* Camera input (opens the camera on mobile) and library input (multi-select). */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>
            Photos{" "}
            <span className="font-normal text-muted-foreground">
              {images.length > 0 ? `(${images.length}/${MAX_IMAGES})` : "(optional)"}
            </span>
          </Label>
        </div>

        {images.length > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {images.map((img, i) => (
              <div key={i} className="group relative aspect-square">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img}
                  alt={`Meal ${i + 1}`}
                  className="size-full rounded-lg object-cover"
                />
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  aria-label={`Remove photo ${i + 1}`}
                  className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {images.length < MAX_IMAGES && (
          <div className="grid grid-cols-2 gap-3">
            <PhotoButton
              icon={Camera}
              label="Take photo"
              onClick={() => cameraInputRef.current?.click()}
            />
            <PhotoButton
              icon={ImagePlus}
              label={images.length > 0 ? "Upload more" : "Upload image(s)"}
              onClick={() => uploadInputRef.current?.click()}
            />
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          Add multiple angles (up to {MAX_IMAGES}) for a more accurate estimate.
        </p>
      </div>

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

/** Local hour (0–23) from a `datetime-local` value, or null if unparseable. */
function hourFromLocal(value: string): number | null {
  const hour = new Date(value).getHours();
  return Number.isNaN(hour) ? null : hour;
}

function PhotoButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-muted/30 py-7 transition-colors hover:border-primary/50 hover:bg-primary/5"
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="size-5" />
      </span>
      <span className="text-sm font-medium">{label}</span>
    </button>
  );
}

function AnalyzingState({ images }: { images: string[] }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-center gap-2 rounded-lg bg-primary/5 p-3 text-sm font-medium text-primary">
        <Loader2 className="size-4 animate-spin" />
        Analyzing your meal with AI…
      </div>
      {images.length > 0 && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {images.map((img, i) => (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              key={i}
              src={img}
              alt={`Analyzing ${i + 1}`}
              className="h-24 w-24 shrink-0 rounded-lg object-cover opacity-70"
            />
          ))}
        </div>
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
