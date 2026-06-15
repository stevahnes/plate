import { TrendingUp } from "lucide-react";
import { TrendCharts } from "@/components/trends/trend-charts";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { loadData } from "@/lib/data";
import { lastNDaysTotals } from "@/lib/nutrition";

export const dynamic = "force-dynamic";

export default async function TrendsPage() {
  const { logs, goals, configured, error } = await loadData();
  const daily = lastNDaysTotals(logs, 30);
  const hasData = logs.length > 0;

  return (
    <div className="space-y-6">
      <ConfigBanner configured={configured} />
      <ErrorBanner error={error} />

      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <TrendingUp className="size-6 text-primary" />
          Trends
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your intake over time versus your goals.
        </p>
      </header>

      {!hasData && configured && !error ? (
        <div className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
          No data yet. Log a few meals to see your trends here.
        </div>
      ) : (
        <TrendCharts data={daily} goals={goals} />
      )}
    </div>
  );
}
