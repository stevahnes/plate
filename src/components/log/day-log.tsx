"use client";

import Link from "next/link";
import { Clock, MapPin, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DateNav } from "@/components/log/date-nav";
import { DeleteButton } from "@/components/log/delete-button";
import { MacroPills } from "@/components/macro-pills";
import { logsOnLocalDay, sumTotals } from "@/lib/nutrition";
import { MEAL_TYPES, type MealLog } from "@/lib/types";
import { formatLocalTime, formatNumber, toDateKey } from "@/lib/utils";

/**
 * The day's meals, grouped by meal type. Runs on the client so "today", the day
 * each log belongs to, and the displayed times all resolve against the device's
 * timezone rather than the server's.
 */
export function DayLog({
  logs,
  isEditor,
  dateParam,
}: {
  logs: MealLog[];
  isEditor: boolean;
  dateParam?: string;
}) {
  const activeDate =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : toDateKey();

  const dayLogs = logsOnLocalDay(logs, activeDate);
  const totals = sumTotals(dayLogs);

  const grouped = MEAL_TYPES.map((type) => ({
    type,
    items: dayLogs
      .filter((l) => l.meal_type === type)
      .sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1)),
  })).filter((g) => g.items.length > 0);

  const addHref = `/add?from=${encodeURIComponent(`/log?date=${activeDate}`)}`;

  return (
    <>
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
              <Link href={addHref}>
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
                  <MealCard
                    key={log.id}
                    log={log}
                    time={formatLocalTime(log.timestamp)}
                    isEditor={isEditor}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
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

/** Matches DayLog's layout so the timezone-resolution swap doesn't shift the page. */
export function DayLogSkeleton() {
  return (
    <>
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="h-9 animate-pulse rounded-md bg-muted" />
          <div className="flex items-center justify-around border-t pt-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="space-y-1.5">
                <div className="h-6 w-12 animate-pulse rounded bg-muted" />
                <div className="h-3 w-10 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <div className="space-y-3">
        {[0, 1].map((i) => (
          <Card key={i}>
            <CardContent className="space-y-2.5 p-4">
              <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
              <div className="h-5 w-full animate-pulse rounded-full bg-muted" />
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
