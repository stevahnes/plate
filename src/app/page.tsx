import { Suspense } from "react";
import { cookies } from "next/headers";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { Greeting } from "@/components/dashboard/greeting";
import { SuggestionWidget } from "@/components/dashboard/suggestion-widget";
import { TodayMeals } from "@/components/dashboard/today-meals";
import { TodaySummary, TodaySummarySkeleton } from "@/components/dashboard/today-summary";
import { WeeklyFocusWidget } from "@/components/dashboard/weekly-focus-widget";
import { Skeleton } from "@/components/ui/skeleton";
import { loadData, loadLatestReview, loadSettings } from "@/lib/data";
import { isSheetsConfigured } from "@/lib/sheets";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Fast, no-network reads — resolved before the first paint so the shell and
  // skeletons render immediately; the Sheets-backed widgets stream in behind
  // their own Suspense boundaries.
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";
  const configured = isSheetsConfigured();

  return (
    <div className="space-y-6">
      <ConfigBanner configured={configured} />
      <Suspense fallback={null}>
        <DashboardErrorBanner />
      </Suspense>

      <Greeting />

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(280px,320px)_minmax(520px,1fr)]">
        <Suspense fallback={<TodaySummarySkeleton />}>
          <TodaySummarySection />
        </Suspense>

        <div className="grid min-w-0 gap-6">
          <Suspense fallback={<WidgetSkeleton />}>
            <WeeklyFocusSection />
          </Suspense>
          <SuggestionWidget />
          <Suspense fallback={<WidgetSkeleton />}>
            <TodayMealsSection isEditor={isEditor} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

/** Streams in the Sheets read-error notice only when a read actually fails. */
async function DashboardErrorBanner() {
  const { error } = await loadData();
  return error ? <ErrorBanner error={error} /> : null;
}

async function TodaySummarySection() {
  const { logs, goals } = await loadData();
  return <TodaySummary logs={logs} goals={goals} />;
}

async function WeeklyFocusSection() {
  const [{ logs }, review, settings] = await Promise.all([
    loadData(),
    loadLatestReview(),
    loadSettings(),
  ]);
  return (
    <WeeklyFocusWidget
      review={review}
      logs={logs}
      activeFocus={settings.activeFocus}
      extrasRules={settings.extrasRules}
    />
  );
}

async function TodayMealsSection({ isEditor }: { isEditor: boolean }) {
  const { logs } = await loadData();
  return <TodayMeals logs={logs} isEditor={isEditor} />;
}

function WidgetSkeleton() {
  return <Skeleton className="h-40 w-full rounded-xl" />;
}
