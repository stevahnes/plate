import { Suspense } from "react";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { Greeting } from "@/components/dashboard/greeting";
import { CoachWidget } from "@/components/dashboard/coach-widget";
import { PrioritiesPanel, PrioritiesSkeleton } from "@/components/dashboard/priorities-panel";
import { WeeklyFocusWidget } from "@/components/dashboard/weekly-focus-widget";
import { Skeleton } from "@/components/ui/skeleton";
import { loadHome } from "@/lib/data";
import { isSheetsConfigured } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Fast, no-network read — resolved before first paint so the shell + greeting
  // render immediately; the Sheets-backed widgets stream in behind Suspense.
  const configured = isSheetsConfigured();

  return (
    <div className="space-y-6">
      <ConfigBanner configured={configured} />
      <Greeting />

      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent />
      </Suspense>
    </div>
  );
}

/** Loads everything the dashboard needs once (item 8), then renders the widgets. */
async function HomeContent() {
  const { logs, goals, weekSplit, workouts, review, activeFocus, logsUnavailable, error } =
    await loadHome();
  return (
    <>
      {error ? <ErrorBanner error={error} /> : null}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <PrioritiesPanel
          logs={logs}
          goals={goals}
          weekSplit={weekSplit}
          workouts={workouts}
          logsUnavailable={logsUnavailable}
        />
        <div className="grid min-w-0 gap-6">
          <WeeklyFocusWidget review={review} logs={logs} activeFocus={activeFocus} />
          <CoachWidget />
        </div>
      </div>
    </>
  );
}

function HomeSkeleton() {
  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
      <PrioritiesSkeleton />
      <div className="grid min-w-0 gap-6">
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}
