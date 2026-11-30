import { cookies } from "next/headers";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { Greeting } from "@/components/dashboard/greeting";
import { SuggestionWidget } from "@/components/dashboard/suggestion-widget";
import { TodayMeals } from "@/components/dashboard/today-meals";
import { TodaySummary } from "@/components/dashboard/today-summary";
import { WeeklyFocusWidget } from "@/components/dashboard/weekly-focus-widget";
import { loadData } from "@/lib/data";
import { getWeeklyReviews } from "@/lib/sheets";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";

  const { logs, goals, configured, error } = await loadData();
  const latestReview = configured
    ? (await getWeeklyReviews().catch(() => []))[0] ?? null
    : null;

  return (
    <div className="space-y-6">
      <ConfigBanner configured={configured} />
      <ErrorBanner error={error} />

      <Greeting />

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(280px,320px)_minmax(520px,1fr)]">
        <TodaySummary logs={logs} goals={goals} />

        <div className="grid min-w-0 gap-6">
          <WeeklyFocusWidget review={latestReview} logs={logs} />
          <SuggestionWidget />
          <TodayMeals logs={logs} isEditor={isEditor} />
        </div>
      </div>
    </div>
  );
}
