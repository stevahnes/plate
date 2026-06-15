import Link from "next/link";
import { ChevronLeft, Utensils } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MealLogger } from "@/components/add/meal-logger";
import { isAIConfigured } from "@/lib/ai";

export const dynamic = "force-dynamic";

export default function AddPage() {
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back
      </Link>

      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Utensils className="size-6 text-primary" />
          Log a meal
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Snap a photo or describe what you ate. AI estimates the macros — you confirm before saving.
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">New entry</CardTitle>
        </CardHeader>
        <CardContent>
          <MealLogger aiEnabled={isAIConfigured()} />
        </CardContent>
      </Card>
    </div>
  );
}
