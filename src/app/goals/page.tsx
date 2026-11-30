import { Suspense } from "react";
import { cookies } from "next/headers";
import { Target } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GoalsForm } from "@/components/goals/goals-form";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { Skeleton } from "@/components/ui/skeleton";
import { loadGoals } from "@/lib/data";
import { isSheetsConfigured } from "@/lib/sheets";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";
  const configured = isSheetsConfigured();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <ConfigBanner configured={configured} />
      <Suspense fallback={null}>
        <GoalsErrorBanner />
      </Suspense>

      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Target className="size-6 text-primary" />
          Daily goals
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Set your daily nutrition targets. Saving appends a new row to the Goals sheet — the most
          recent entry is always treated as active.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Targets</CardTitle>
          <CardDescription>These power the progress rings on your dashboard.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<GoalsFormSkeleton />}>
            <GoalsSection configured={configured} isEditor={isEditor} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}

async function GoalsErrorBanner() {
  const { error } = await loadGoals();
  return error ? <ErrorBanner error={error} /> : null;
}

async function GoalsSection({
  configured,
  isEditor,
}: {
  configured: boolean;
  isEditor: boolean;
}) {
  const { goals } = await loadGoals();
  return <GoalsForm initial={goals} disabled={!configured} readOnly={!isEditor} />;
}

function GoalsFormSkeleton() {
  return (
    <div className="space-y-5">
      <div className="divide-y rounded-xl border">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="space-y-3 p-4">
            <Skeleton className="h-4 w-32" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          </div>
        ))}
      </div>
      <Skeleton className="h-12 w-36" />
    </div>
  );
}
