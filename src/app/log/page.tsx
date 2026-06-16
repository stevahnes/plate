import Link from "next/link";
import { cookies } from "next/headers";
import { Clock, MapPin, NotebookPen, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DateNav } from "@/components/log/date-nav";
import { DeleteButton } from "@/components/log/delete-button";
import { MacroPills } from "@/components/macro-pills";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { loadData } from "@/lib/data";
import { sumTotals } from "@/lib/nutrition";
import { MEAL_TYPES, type MealLog } from "@/lib/types";
import { formatNumber, toDateKey } from "@/lib/utils";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

function formatTime(timestamp: string): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export default async function LogPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  const activeDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : toDateKey();

  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";

  const { logs, configured, error } = await loadData();
  const dayLogs = logs.filter((l) => l.date === activeDate);
  const totals = sumTotals(dayLogs);

  const grouped = MEAL_TYPES.map((type) => ({
    type,
    items: dayLogs
      .filter((l) => l.meal_type === type)
      .sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1)),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <ConfigBanner configured={configured} />
      <ErrorBanner error={error} />

      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <NotebookPen className="size-6 text-primary" />
          Daily log
        </h1>
      </header>

      <Card>
        <CardContent className="space-y-4 p-4">
          <DateNav date={activeDate} />
          <div className="flex items-center justify-around border-t pt-3 text-center">
            <Stat label="Calories" value={`${formatNumber(totals.calories)}`} unit="kcal" />
            <Stat label="Protein" value={`${formatNumber(totals.protein_g)}`} unit="g" />
            <Stat label="Carbs" value={`${formatNumber(totals.carbs_g)}`} unit="g" />
            <Stat label="Fats" value={`${formatNumber(totals.fats_g)}`} unit="g" />
          </div>
        </CardContent>
      </Card>

      {grouped.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <p className="text-sm text-muted-foreground">No meals logged for this day.</p>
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
        <div className="space-y-6">
          {grouped.map((group) => (
            <section key={group.type} className="space-y-3">
              <h2 className="text-sm font-semibold text-muted-foreground">{group.type}</h2>
              <div className="space-y-3">
                {group.items.map((log) => (
                  <MealCard key={log.id} log={log} time={formatTime(log.timestamp)} isEditor={isEditor} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div>
      <p className="text-lg font-semibold tabular-nums">
        {value}
        <span className="ml-0.5 text-xs font-normal text-muted-foreground">{unit}</span>
      </p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function MealCard({ log, time, isEditor }: { log: MealLog; time: string; isEditor: boolean }) {
  return (
    <Card>
      <CardContent className="space-y-2.5 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="font-medium leading-snug">{log.description}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              {time && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3" />
                  {time}
                </span>
              )}
              {log.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3" />
                  {log.location}
                </span>
              )}
            </div>
          </div>
          {isEditor && <DeleteButton id={log.id} />}
        </div>
        <MacroPills log={log} />
      </CardContent>
    </Card>
  );
}
