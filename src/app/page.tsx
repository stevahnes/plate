import { Suspense } from "react";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { Greeting } from "@/components/dashboard/greeting";
import { SuggestionWidget } from "@/components/dashboard/suggestion-widget";
import { PrioritiesPanel, PrioritiesSkeleton } from "@/components/dashboard/priorities-panel";
import { WeeklyFocusWidget } from "@/components/dashboard/weekly-focus-widget";
import { Skeleton } from "@/components/ui/skeleton";
import { loadData, loadLatestReview, loadSettings } from "@/lib/data";
import { isSheetsConfigured } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Fast, no-network reads — resolved before the first paint so the shell and
  // skeletons render immediately; the Sheets-backed widgets stream in behind
  // their own Suspense boundaries.
  const configured = isSheetsConfigured();

  return (
    <div className="space-y-6">
      <ConfigBanner configured={configured} />
      <Suspense fallback={null}>
        <DashboardErrorBanner />
      </Suspense>

      <Greeting />

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <Suspense fallback={<PrioritiesSkeleton />}>
          <PrioritiesSection />
        </Suspense>

        <div className="grid min-w-0 gap-6">
          <Suspense fallback={<WidgetSkeleton />}>
            <WeeklyFocusSection />
          </Suspense>
          <SuggestionWidget />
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

async function PrioritiesSection() {
  const { logs, goals } = await loadData();
  return <PrioritiesPanel logs={logs} goals={goals} />;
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

function WidgetSkeleton() {
  return <Skeleton className="h-40 w-full rounded-xl" />;
}
