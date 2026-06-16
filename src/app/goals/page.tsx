import { cookies } from "next/headers";
import { Target } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GoalsForm } from "@/components/goals/goals-form";
import { ConfigBanner } from "@/components/config-banner";
import { ErrorBanner } from "@/components/error-banner";
import { loadData } from "@/lib/data";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const store = await cookies();
  const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
  const isEditor = role === null || role === "edit";

  const { goals, configured, error } = await loadData();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <ConfigBanner configured={configured} />
      <ErrorBanner error={error} />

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
          <GoalsForm initial={goals} disabled={!configured} readOnly={!isEditor} />
        </CardContent>
      </Card>
    </div>
  );
}
