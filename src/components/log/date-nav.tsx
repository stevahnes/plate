"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toDateKey } from "@/lib/utils";

function shift(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toDateKey(dt);
}

export function DateNav({ date }: { date: string }) {
  const router = useRouter();
  const today = toDateKey();
  const isToday = date === today;

  function go(target: string) {
    router.push(`/log?date=${target}`);
  }

  const [y, m, d] = date.split("-").map(Number);
  const label = new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="flex items-center justify-between gap-2">
      <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => go(shift(date, -1))}>
        <ChevronLeft className="size-4" />
      </Button>

      <div className="flex flex-1 flex-col items-center">
        <label className="relative inline-flex cursor-pointer items-center gap-2 font-medium">
          <CalendarDays className="size-4 text-muted-foreground" />
          {isToday ? "Today" : label}
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => e.target.value && go(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="Pick a date"
          />
        </label>
        {!isToday && <span className="text-xs text-muted-foreground">{label}</span>}
      </div>

      <Button
        variant="outline"
        size="icon"
        aria-label="Next day"
        disabled={isToday}
        onClick={() => go(shift(date, 1))}
      >
        <ChevronRight className="size-4" />
      </Button>
    </div>
  );
}
