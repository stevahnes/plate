import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { ChevronLeft, Utensils } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { MacroPills } from "@/components/macro-pills";
import { DeleteFoodButton } from "@/components/foods/delete-food-button";
import { SavedFoodForm } from "@/components/foods/saved-food-form";
import { Skeleton } from "@/components/ui/skeleton";
import { loadSavedFoods } from "@/lib/data";
import { isSheetsConfigured } from "@/lib/sheets";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { safeInternalPath } from "@/lib/utils";
import type { SavedFood } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function FoodsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  // "/add" passes its own return target along, so going Back resumes the flow
  // where it started rather than dropping the origin.
  const { from } = await searchParams;
  const backHref = from
    ? `/add?from=${encodeURIComponent(safeInternalPath(from, "/log"))}`
    : "/add";

  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back
      </Link>

      <ConfigBanner configured={isSheetsConfigured()} />
      <Suspense fallback={null}>
        <FoodsErrorBanner />
      </Suspense>

      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Utensils className="size-6 text-primary" />
          Frequent foods
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Foods you can quick-add from the &quot;Frequent&quot; tab when logging a meal.
        </p>
      </header>

      <Suspense fallback={<SavedFoodsSkeleton />}>
        <SavedFoodsSection isEditor={isEditor} />
      </Suspense>

      {isEditor ? (
        <Card>
          <CardHeader>
            <CardTitle>Add a food</CardTitle>
            <CardDescription>
              For a food you know the numbers for without photographing it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SavedFoodForm />
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">
          You have view-only access. Unlock with the edit passcode to add or remove foods.
        </p>
      )}
    </div>
  );
}

async function FoodsErrorBanner() {
  const { error } = await loadSavedFoods();
  return error ? <ErrorBanner error={error} /> : null;
}

async function SavedFoodsSection({ isEditor }: { isEditor: boolean }) {
  const { foods } = await loadSavedFoods();
  const sorted = [...foods].sort(
    (a, b) => b.usage_count - a.usage_count || a.name.localeCompare(b.name),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Saved foods</CardTitle>
        <CardDescription>
          {sorted.length > 0
            ? `${sorted.length} saved`
            : "None yet — add one below, or save one from the AI confirm screen next time you log a meal."}
        </CardDescription>
      </CardHeader>
      {sorted.length > 0 && (
        <CardContent className="space-y-2.5">
          {sorted.map((food) => (
            <FoodCard key={food.id} food={food} isEditor={isEditor} />
          ))}
        </CardContent>
      )}
    </Card>
  );
}

function SavedFoodsSkeleton() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Saved foods</CardTitle>
        <CardDescription>Loading…</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 w-full rounded-lg" />
        ))}
      </CardContent>
    </Card>
  );
}

function FoodCard({ food, isEditor }: { food: SavedFood; isEditor: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
      <div className="min-w-0 space-y-1.5">
        <p className="font-medium leading-snug">{food.name}</p>
        <p className="text-xs text-muted-foreground">
          {food.serving_size} {food.serving_unit}
          {food.location ? ` · ${food.location}` : ""}
          {food.usage_count > 0 ? ` · used ${food.usage_count}x` : ""}
        </p>
        <MacroPills log={food} />
      </div>
      {isEditor && <DeleteFoodButton id={food.id} />}
    </div>
  );
}
