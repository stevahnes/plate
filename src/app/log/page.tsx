import { Suspense } from "react";
import { cookies } from "next/headers";
import { NotebookPen } from "lucide-react";
import { ClientOnly } from "@/components/client-only";
import { DayLog, DayLogSkeleton } from "@/components/log/day-log";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { loadData } from "@/lib/data";
import { isSheetsConfigured } from "@/lib/sheets";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LogPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;

  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <ConfigBanner configured={isSheetsConfigured()} />
      <Suspense fallback={null}>
        <LogErrorBanner />
      </Suspense>

      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <NotebookPen className="size-6 text-primary" />
          Daily log
        </h1>
      </header>

      <Suspense fallback={<DayLogSkeleton />}>
        <LogSection isEditor={isEditor} dateParam={date} />
      </Suspense>
    </div>
  );
}

async function LogErrorBanner() {
  const { error } = await loadData();
  return error ? <ErrorBanner error={error} /> : null;
}

async function LogSection({
  isEditor,
  dateParam,
}: {
  isEditor: boolean;
  dateParam?: string;
}) {
  const { logs, goals, weekSplit } = await loadData();
  // Which day a log belongs to depends on the viewer's timezone, so the day view
  // is resolved on the client.
  return (
    <ClientOnly fallback={<DayLogSkeleton />}>
      <DayLog
        logs={logs}
        goals={goals}
        weekSplit={weekSplit}
        isEditor={isEditor}
        dateParam={dateParam}
      />
    </ClientOnly>
  );
}
