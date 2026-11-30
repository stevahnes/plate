import { Suspense } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import Link from "next/link";
import { ChevronLeft, Utensils } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MealLogger } from "@/components/add/meal-logger";
import { Skeleton } from "@/components/ui/skeleton";
import { isAIConfigured } from "@/lib/ai";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { loadSavedFoods } from "@/lib/data";
import { safeInternalPath } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AddPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const editPasscode = process.env.APP_PASSCODE;
  if (editPasscode) {
    const store = await cookies();
    const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
    if (role !== "edit") redirect("/");
  }

  // Where to return after saving: the page the user was on when they hit "+".
  // Reject "/add" itself so a stale link can't strand them on this screen.
  const { from } = await searchParams;
  const candidate = safeInternalPath(from, "/log");
  const returnTo = candidate.startsWith("/add") ? "/log" : candidate;

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Link
        href={returnTo}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back
      </Link>

      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Utensils className="size-6 text-primary" />
            Log a meal
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Snap a photo or pick a frequent food. AI estimates the macros — you confirm before saving.
          </p>
        </div>
        {/* Carry the origin through the detour so coming back here keeps it. */}
        <Link
          href={`/foods?from=${encodeURIComponent(returnTo)}`}
          className="shrink-0 whitespace-nowrap text-sm text-muted-foreground hover:text-foreground"
        >
          Manage foods
        </Link>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">New entry</CardTitle>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<MealLoggerSkeleton />}>
            <LoggerSection aiEnabled={isAIConfigured()} returnTo={returnTo} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}

async function LoggerSection({
  aiEnabled,
  returnTo,
}: {
  aiEnabled: boolean;
  returnTo: string;
}) {
  // Saved foods only feed the "Frequent" tab; streaming them keeps the shell and
  // the photo flow responsive while the catalog loads.
  const { foods } = await loadSavedFoods();
  return <MealLogger aiEnabled={aiEnabled} savedFoods={foods} returnTo={returnTo} />;
}

function MealLoggerSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-10 w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-28 rounded-xl" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
      <Skeleton className="h-24 w-full rounded-md" />
      <Skeleton className="h-12 w-full rounded-lg" />
    </div>
  );
}
