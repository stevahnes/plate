import { cookies } from "next/headers";
import { CalendarRange } from "lucide-react";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { WeeklyReviewView } from "@/components/weekly/weekly-review";
import { loadData } from "@/lib/data";
import { getWeeklyReviews } from "@/lib/sheets";
import { isAIConfigured } from "@/lib/ai";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function WeeklyPage() {
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";

  const { goals, configured, error } = await loadData();
  const reviews = configured ? await getWeeklyReviews().catch(() => []) : [];

  return (
    <div className="space-y-6">
      <ConfigBanner configured={configured} />
      <ErrorBanner error={error} />

      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <CalendarRange className="size-6 text-primary" />
          Weekly Review
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your nutritionist-style recap — the quick read up top, the full analysis below.
        </p>
      </header>

      <WeeklyReviewView
        reviews={reviews}
        goals={goals}
        isEditor={isEditor}
        aiConfigured={isAIConfigured()}
      />
    </div>
  );
}
