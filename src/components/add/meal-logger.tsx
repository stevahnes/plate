"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Bookmark,
  Camera,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  MapPin,
  MessageCircle,
  Search,
  Send,
  Sparkles,
  X,
  Check,
  RotateCcw,
  ArrowRight,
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
import { createSavedFood, recordSavedFoodUsage } from "@/app/actions/saved-foods";
import { Markdown } from "@/components/markdown";
import { MACROS } from "@/lib/macros";
import { scaleFoodMacros } from "@/lib/nutrition";
import { EMPTY_TOTALS, MEAL_TYPES, type MealAnalysis, type MealType, type SavedFood } from "@/lib/types";
import { fileToResizedDataUrl } from "@/lib/image";
import { cn, formatNumber, mealTypeForHour, toDateTimeLocalValue } from "@/lib/utils";

type Phase = "input" | "amount" | "analyzing" | "confirm";
type Mode = "photo" | "frequent";

interface Draft extends MealAnalysis {
  location: string;
}

const MAX_IMAGES = 5;

export function MealLogger({
  aiEnabled,
  savedFoods,
  returnTo,
}: {
  aiEnabled: boolean;
  savedFoods: SavedFood[];
  /** Page to go back to after saving — where the user was when they hit "+". */
  returnTo: string;
}) {
  const router = useRouter();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>("input");
  const [mode, setMode] = useState<Mode>("photo");
  const [images, setImages] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, startTransition] = useTransition();
  // Captured the moment the page opens; user can override before saving.
  const [loggedAt, setLoggedAt] = useState(() => toDateTimeLocalValue(new Date()));
  // A meal was just saved and the form was re-blanked for the next one. Drives
  // the inline confirmation; cleared as soon as the user starts a new entry.
  const [justSaved, setJustSaved] = useState(false);
  // Whether the user has explicitly chosen a meal type. Until they do, the meal
  // type auto-follows the logged time (Breakfast/Lunch/Dinner/Snack).
  const [mealTypeManual, setMealTypeManual] = useState(false);
  // "Challenge the AI" review conversation.
  const [challenge, setChallenge] = useState("");
  const [chat, setChat] = useState<RefineTurn[]>([]);
  const [refining, startRefine] = useTransition();

  // Frequent-food picker.
  const [search, setSearch] = useState("");
  const [selectedFood, setSelectedFood] = useState<SavedFood | null>(null);
  const [amount, setAmount] = useState("");

  // Save-as-frequent-food (only offered on the AI/photo confirm screen). The
  // name is kept separate from `draft.description`: the description covers this
  // serving ("2 pan-fried eggs"), while the catalog entry names the food itself
  // because quantity already lives in serving_unit/serving_size.
  const [saveAsFood, setSaveAsFood] = useState(false);
  const [foodName, setFoodName] = useState("");
  const [foodUnit, setFoodUnit] = useState("");
  const [foodQuantity, setFoodQuantity] = useState("1");

  const filteredFoods = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q ? savedFoods.filter((f) => f.name.toLowerCase().includes(q)) : savedFoods;
    return [...list].sort((a, b) => b.usage_count - a.usage_count || a.name.localeCompare(b.name));
  }, [savedFoods, search]);

  async function handleFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setError(null);
    setJustSaved(false);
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
    setJustSaved(false);
    if (images.length === 0 && !notes.trim()) {
      setError("Add at least one photo or a short description to analyze.");
      return;
    }
    setPhase("analyzing");
    setChat([]);
    startTransition(async () => {
      try {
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
      } catch (err) {
        // Never strand the user on the spinner if the action throws.
        console.error("analyzeMealImage failed", err);
        setError(err instanceof Error ? err.message : "Analysis failed.");
        setPhase("input");
      }
    });
  }

  function pickFood(food: SavedFood) {
    setError(null);
    setJustSaved(false);
    setSelectedFood(food);
    setAmount(String(food.serving_size));
    setPhase("amount");
  }

  function backToPicker() {
    setPhase("input");
    setSelectedFood(null);
    setError(null);
  }

  function confirmAmount() {
    if (!selectedFood) return;
    const amt = Number(amount);
    if (!(amt > 0)) {
      setError("Enter an amount greater than 0.");
      return;
    }
    setError(null);
    const scaled = scaleFoodMacros(selectedFood, amt);
    setMealTypeManual(true);
    setDraft({
      meal_type: selectedFood.meal_type,
      description: selectedFood.name,
      // Already a catalog label — it's where the convention came from.
      food_name: selectedFood.name,
      ...scaled,
      location: selectedFood.location,
    });
    setPhase("confirm");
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
      try {
        const res = await refineMealAnalysis({
          current: {
            meal_type: draft.meal_type,
            description: draft.description,
            food_name: draft.food_name,
            calories: draft.calories,
            protein_g: draft.protein_g,
            carbs_g: draft.carbs_g,
            fats_g: draft.fats_g,
            cholesterol_mg: draft.cholesterol_mg,
            fibre_g: draft.fibre_g,
          },
          message,
          userNotes: notes,
          base64Images: images.map((data) => ({ data })),
          history: historySnapshot,
        });
        if (res.ok && res.data) {
          const { reply, ...estimate } = res.data;
          setDraft((d) => (d ? { ...d, ...estimate } : d));
          setChat((c) => [...c, { role: "assistant", text: reply }]);
        } else {
          setError(res.error ?? "Couldn't refine the estimate.");
        }
      } catch (err) {
        console.error("refineMealAnalysis failed", err);
        setError(err instanceof Error ? err.message : "Couldn't refine the estimate.");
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
    // Validate the date *before* the transition: `new Date(bad).toISOString()`
    // throws, and a throw inside the async transition would otherwise be
    // swallowed — leaving the screen frozen with no feedback.
    const when = new Date(loggedAt);
    if (Number.isNaN(when.getTime())) {
      setError("That date & time looks invalid — please re-enter it.");
      return;
    }

    startTransition(async () => {
      try {
        const res = await saveLog({
          meal_type: draft.meal_type,
          description: draft.description,
          calories: draft.calories,
          protein_g: draft.protein_g,
          carbs_g: draft.carbs_g,
          fats_g: draft.fats_g,
          cholesterol_mg: draft.cholesterol_mg,
          fibre_g: draft.fibre_g,
          location: draft.location,
          timestamp: when.toISOString(),
          // `loggedAt` is already device-local wall clock, so its date part *is*
          // the local day key — no conversion needed.
          date: loggedAt.slice(0, 10),
        });
        if (!res.ok) {
          setError(res.error ?? "Failed to save.");
          return;
        }

        // Catalog bookkeeping is best-effort — it must never block the navigation
        // or resurface as a save failure (the meal itself already saved).
        if (selectedFood) {
          // Swallows its own failures and returns void — awaiting just keeps it
          // inside the transition rather than racing the re-render.
          await recordSavedFoodUsage(selectedFood.id);
        } else if (saveAsFood && foodUnit.trim() && Number(foodQuantity) > 0) {
          const saved = await createSavedFood({
            name: foodName.trim() || draft.food_name.trim() || draft.description,
            meal_type: draft.meal_type,
            location: draft.location,
            serving_unit: foodUnit.trim(),
            serving_size: Number(foodQuantity),
            calories: draft.calories,
            protein_g: draft.protein_g,
            carbs_g: draft.carbs_g,
            fats_g: draft.fats_g,
            cholesterol_mg: draft.cholesterol_mg,
            fibre_g: draft.fibre_g,
          });
          if (!saved.ok) console.error("createSavedFood failed", saved.error);
        }

        // The meal is saved. Stay on /add with a freshly blanked form so the next
        // item can be logged straight away — leaving is an explicit "Done". The
        // reset also means a second tap can't re-save the same meal.
        reset();
        setJustSaved(true);
        // Picks up anything the save created server-side, e.g. a new frequent food.
        router.refresh();
      } catch (err) {
        console.error("save meal failed", err);
        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong saving your meal. Please try again.",
        );
      }
    });
  }

  /**
   * Returns the form to a blank first entry. Note this clears the photos, notes,
   * location and re-stamps the timestamp: `loggedAt` is only lazily initialised
   * at mount, so without re-stamping, the next entry would silently inherit the
   * previous one's time. Deliberately leaves `justSaved` alone — the caller
   * decides whether this reset is a save or a "Start over".
   */
  function reset() {
    setPhase("input");
    setMode("photo");
    setDraft(null);
    setError(null);
    setImages([]);
    setNotes("");
    setLocation("");
    setLoggedAt(toDateTimeLocalValue(new Date()));
    setChat([]);
    setChallenge("");
    setMealTypeManual(false);
    setSelectedFood(null);
    setAmount("");
    setSearch("");
    setSaveAsFood(false);
    setFoodName("");
    setFoodUnit("");
    setFoodQuantity("1");
  }

  /** Explicit exit — back to wherever "+" was tapped. */
  function done() {
    router.push(returnTo);
    router.refresh();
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

  if (phase === "amount" && selectedFood) {
    const preview = amount ? scaleFoodMacros(selectedFood, Number(amount) || 0) : EMPTY_TOTALS;
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={backToPicker}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" />
          Back
        </button>

        <div>
          <p className="text-lg font-semibold leading-snug">{selectedFood.name}</p>
          {selectedFood.location && (
            <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin className="size-3.5" />
              {selectedFood.location}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="amount">Amount ({selectedFood.serving_unit})</Label>
          <Input
            id="amount"
            type="number"
            inputMode="decimal"
            min={0}
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {MACROS.map((m) => (
            <div key={m.key} className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="size-2 rounded-full" style={{ backgroundColor: m.color }} />
                {m.label}
              </p>
              <p className="text-lg font-semibold tabular-nums">
                {formatNumber(preview[m.key], 1)}
                <span className="ml-0.5 text-xs font-normal text-muted-foreground">{m.unit}</span>
              </p>
            </div>
          ))}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button onClick={confirmAmount} size="lg" className="w-full">
          Continue
        </Button>
      </div>
    );
  }

  if (phase === "confirm" && draft) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2 rounded-lg bg-primary/5 p-3 text-sm">
          {selectedFood ? (
            <>
              <Bookmark className="size-4 shrink-0 text-primary" />
              <span>From your saved foods — review and tweak anything before saving.</span>
            </>
          ) : (
            <>
              <Sparkles className="size-4 shrink-0 text-primary" />
              <span>AI estimate ready — review and tweak anything before saving.</span>
            </>
          )}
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

        {!selectedFood && (
          <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={saveAsFood}
                onChange={(e) => {
                  setSaveAsFood(e.target.checked);
                  // Seed from the AI's catalog label, but never clobber an edit.
                  if (e.target.checked && !foodName.trim()) setFoodName(draft.food_name);
                }}
                className="size-4 rounded border-input"
              />
              <Bookmark className="size-4 text-primary" />
              Also save this as a frequent food
            </label>

            {saveAsFood && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="food_name">Name</Label>
                  <Input
                    id="food_name"
                    value={foodName}
                    onChange={(e) => setFoodName(e.target.value)}
                    placeholder="e.g. Pan-fried Egg"
                  />
                  <p className="text-xs text-muted-foreground">
                    Names the food, not this serving — leave the quantity out, it&apos;s
                    set below.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="food_unit">Unit</Label>
                    <Input
                      id="food_unit"
                      value={foodUnit}
                      onChange={(e) => setFoodUnit(e.target.value)}
                      placeholder="e.g. portion, piece, g, ml"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="food_quantity">Quantity</Label>
                    <Input
                      id="food_quantity"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={foodQuantity}
                      onChange={(e) => setFoodQuantity(e.target.value)}
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  The macros above are for {foodQuantity || "1"} {foodUnit.trim() || "unit"}.
                </p>
              </>
            )}
          </div>
        )}

        {/* Challenge / ask the AI before saving */}
        {!selectedFood && (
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
        )}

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
          <Button
            onClick={done}
            variant="ghost"
            size="lg"
            disabled={pending || refining}
          >
            Done
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    );
  }

  // input phase
  return (
    <div className="space-y-5">
      {justSaved && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary/5 p-3">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
            <Check className="size-4" />
            Saved! Log another below.
          </span>
          <Button onClick={done} variant="outline" size="sm">
            Done
            <ArrowRight className="size-4" />
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-1">
        <button
          type="button"
          onClick={() => setMode("photo")}
          className={cn(
            "rounded-md py-2 text-sm font-medium transition-colors",
            mode === "photo" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
          )}
        >
          Photo
        </button>
        <button
          type="button"
          onClick={() => setMode("frequent")}
          className={cn(
            "rounded-md py-2 text-sm font-medium transition-colors",
            mode === "frequent" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
          )}
        >
          Frequent
        </button>
      </div>

      {mode === "frequent" ? (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved foods"
              className="pl-9"
            />
          </div>

          {filteredFoods.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              No saved foods yet — analyze a photo and check &quot;save this as a frequent
              food&quot;, or{" "}
              <Link
                href={`/foods?from=${encodeURIComponent(returnTo)}`}
                className="text-primary underline underline-offset-2"
              >
                add one manually
              </Link>
              .
            </p>
          ) : (
            <div className="space-y-2">
              {filteredFoods.map((food) => (
                <button
                  key={food.id}
                  type="button"
                  onClick={() => pickFood(food)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{food.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {food.serving_size} {food.serving_unit} · {formatNumber(food.calories)} kcal
                    </p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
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
              onChange={(e) => {
                setNotes(e.target.value);
                setJustSaved(false);
              }}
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
                onChange={(e) => {
                  setLocation(e.target.value);
                  setJustSaved(false);
                }}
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
        </>
      )}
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
          {Array.from({ length: 6 }).map((_, i) => (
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
