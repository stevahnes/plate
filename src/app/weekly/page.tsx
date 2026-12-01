import { Suspense } from "react";
import { cookies } from "next/headers";
import { CalendarRange } from "lucide-react";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { WeeklyReviewView, ReviewSkeleton } from "@/components/weekly/weekly-review";
import { loadWeekly, loadSettings } from "@/lib/data";
import { isSheetsConfigured } from "@/lib/sheets";
import { isAIConfigured } from "@/lib/ai";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function WeeklyPage() {
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";

  return (
    <div className="space-y-6">
      <ConfigBanner configured={isSheetsConfigured()} />
      <Suspense fallback={null}>
        <WeeklyErrorBanner />
      </Suspense>

      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <CalendarRange className="size-6 text-primary" />
          Weekly Review
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your nutritionist-style recap — the quick read up top, the full analysis below.
        </p>
      </header>

      <Suspense fallback={<ReviewSkeleton />}>
        <WeeklySection isEditor={isEditor} aiConfigured={isAIConfigured()} />
      </Suspense>
    </div>
  );
}

async function WeeklyErrorBanner() {
  const { error } = await loadWeekly();
  return error ? <ErrorBanner error={error} /> : null;
}

async function WeeklySection({
  isEditor,
  aiConfigured,
}: {
  isEditor: boolean;
  aiConfigured: boolean;
}) {
  const [{ goals, reviews }, settings] = await Promise.all([loadWeekly(), loadSettings()]);
  const activeFocus = settings.activeFocus ?? reviews[0]?.focus_metric ?? null;
  return (
    <WeeklyReviewView
      reviews={reviews}
      goals={goals}
      isEditor={isEditor}
      aiConfigured={aiConfigured}
      activeFocus={activeFocus}
      extrasRules={settings.extrasRules}
    />
  );
}
