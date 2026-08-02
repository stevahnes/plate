import { TrendingUp } from "lucide-react";
import { TrendCharts } from "@/components/trends/trend-charts";
import { ClientOnly } from "@/components/client-only";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { loadData } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function TrendsPage() {
  const { logs, goals, configured, error } = await loadData();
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
        /* Day bucketing and the trailing window are timezone-dependent, so the
           whole chart set — including the averages rendered as text — resolves on
           the client. */
        <ClientOnly fallback={<TrendChartsSkeleton />}>
          <TrendCharts logs={logs} goals={goals} />
        </ClientOnly>
      )}
    </div>
  );
}

function TrendChartsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-11 w-full animate-pulse rounded-lg bg-muted" />
      {[0, 1, 2].map((i) => (
        <Card key={i}>
          <CardHeader className="pb-2">
            <div className="h-5 w-40 animate-pulse rounded bg-muted" />
          </CardHeader>
          <CardContent>
            <div className="h-56 w-full animate-pulse rounded bg-muted" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
