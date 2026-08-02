import { redirect } from "next/navigation";
import { UnlockForm, UnlockIcon } from "@/components/unlock-form";
import { Card, CardContent } from "@/components/ui/card";
import { isPasscodeConfigured } from "@/lib/auth";
import { safeInternalPath } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function UnlockPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  // If no passcode is configured the app isn't locked — skip the gate.
  if (!isPasscodeConfigured()) redirect("/");

  const { from } = await searchParams;
  const safeFrom = safeInternalPath(from, "/");

  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center px-4">
      <div className="flex w-full max-w-sm flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <UnlockIcon />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Plate is locked</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter your passcode to continue.{" "}
              {process.env.APP_VIEW_PASSCODE
                ? "Use the edit passcode for full access, or the view passcode for read-only access."
                : null}
            </p>
          </div>
        </div>
        <Card className="w-full">
          <CardContent className="p-5">
            <UnlockForm from={safeFrom} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
