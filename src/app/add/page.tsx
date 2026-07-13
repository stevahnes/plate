import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import Link from "next/link";
import { ChevronLeft, Utensils } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MealLogger } from "@/components/add/meal-logger";
import { isAIConfigured } from "@/lib/ai";
import { AUTH_COOKIE, getSessionRole } from "@/lib/auth";
import { getSavedFoods, isSheetsConfigured } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export default async function AddPage() {
  const editPasscode = process.env.APP_PASSCODE;
  if (editPasscode) {
    const store = await cookies();
    const role = await getSessionRole(store.get(AUTH_COOKIE)?.value);
    if (role !== "edit") redirect("/");
  }

  const savedFoods = isSheetsConfigured() ? await getSavedFoods().catch(() => []) : [];

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back
      </Link>

      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Utensils className="size-6 text-primary" />
            Log a meal
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Snap a photo or pick a frequent food. AI estimates the macros — you confirm before saving.
          </p>
        </div>
        <Link
          href="/foods"
          className="shrink-0 whitespace-nowrap text-sm text-muted-foreground hover:text-foreground"
        >
          Manage foods
        </Link>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">New entry</CardTitle>
        </CardHeader>
        <CardContent>
          <MealLogger aiEnabled={isAIConfigured()} savedFoods={savedFoods} />
        </CardContent>
      </Card>
    </div>
  );
}
