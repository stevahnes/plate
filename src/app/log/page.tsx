import { cookies } from "next/headers";
import { NotebookPen } from "lucide-react";
import { ClientOnly } from "@/components/client-only";
import { DayLog, DayLogSkeleton } from "@/components/log/day-log";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { loadData } from "@/lib/data";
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

  const { logs, configured, error } = await loadData();

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <ConfigBanner configured={configured} />
      <ErrorBanner error={error} />

      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <NotebookPen className="size-6 text-primary" />
          Daily log
        </h1>
      </header>

      {/* Which day a log belongs to depends on the viewer's timezone, so the day
          view is resolved on the client. */}
      <ClientOnly fallback={<DayLogSkeleton />}>
        <DayLog logs={logs} isEditor={isEditor} dateParam={date} />
      </ClientOnly>
    </div>
  );
}
