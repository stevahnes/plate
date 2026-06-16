import Link from "next/link";
import { cookies } from "next/headers";
import { Flame, Plus, Sparkles, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MacroRing, MacroBar } from "@/components/macro-ring";
import { CalorieSparkline } from "@/components/dashboard/calorie-sparkline";
import { SuggestionWidget } from "@/components/dashboard/suggestion-widget";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { loadData } from "@/lib/data";
import { lastNDaysTotals, sumTotals } from "@/lib/nutrition";
import { MACROS } from "@/lib/macros";
import { toDateKey } from "@/lib/utils";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";

  const { logs, goals, configured, error } = await loadData();
  const today = toDateKey();
  const todayLogs = logs.filter((l) => l.date === today);
  const totals = sumTotals(todayLogs);
  const week = lastNDaysTotals(logs, 7);

  const calorieMacro = MACROS[0];
  const secondaryMacros = MACROS.slice(1);

  return (
    <div className="space-y-6">
      <ConfigBanner configured={configured} />
      <ErrorBanner error={error} />

      <header className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{greeting()}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Today&apos;s plate</h1>
        </div>
        {isEditor && (
          <Button asChild className="hidden sm:inline-flex">
            <Link href="/add">
              <Plus className="size-4" />
              Quick Log
            </Link>
          </Button>
        )}
      </header>

      {/* Calories hero + secondary macros */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Flame className="size-4 text-[var(--calories)]" />
              Calories
            </CardTitle>
          </CardHeader>
          <CardContent className="flex justify-center pt-2">
            <MacroRing
              value={totals.calories}
              goal={goals.target_calories}
              label="Eaten today"
              unit={calorieMacro.unit}
              color={calorieMacro.color}
              size={180}
              stroke={14}
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Macronutrients</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 pt-2 sm:grid-cols-2">
            {secondaryMacros.map((m) => (
              <MacroBar
                key={m.key}
                value={totals[m.key]}
                goal={goals[m.goalKey]}
                label={m.label}
                unit={m.unit}
                color={m.color}
              />
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Trend + suggestion */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="size-4 text-primary" />
              7-day calories
            </CardTitle>
            <Link href="/trends" className="text-xs font-medium text-primary hover:underline">
              View trends
            </Link>
          </CardHeader>
          <CardContent>
            <CalorieSparkline data={week} goal={goals.target_calories} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 text-primary" />
              What should I eat?
            </CardTitle>
          </CardHeader>
          <CardContent>
            <SuggestionWidget />
          </CardContent>
        </Card>
      </div>

      {/* Today summary */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-base">
            Today&apos;s meals
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              {todayLogs.length} logged
            </span>
          </CardTitle>
          <Link href="/log" className="text-xs font-medium text-primary hover:underline">
            Open daily log
          </Link>
        </CardHeader>
        <CardContent>
          {todayLogs.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <p className="text-sm text-muted-foreground">
                Nothing logged yet today. Snap your first meal to get started.
              </p>
              {isEditor && (
                <Button asChild variant="outline" size="sm">
                  <Link href="/add">
                    <Plus className="size-4" />
                    Log a meal
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <ul className="divide-y">
              {todayLogs
                .slice()
                .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
                .map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.description}</p>
                      <p className="text-xs text-muted-foreground">{l.meal_type}</p>
                    </div>
                    <span className="shrink-0 text-sm font-medium tabular-nums text-[var(--calories)]">
                      {l.calories} kcal
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
