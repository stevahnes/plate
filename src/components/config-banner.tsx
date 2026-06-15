import { AlertTriangle } from "lucide-react";

/**
 * Shown when Google Sheets credentials are missing so the app degrades
 * gracefully instead of crashing.
 */
export function ConfigBanner({ configured }: { configured: boolean }) {
  if (configured) return null;
  return (
    <div className="mb-5 flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-medium">Google Sheets isn&apos;t connected yet.</p>
        <p className="text-amber-700/80 dark:text-amber-300/80">
          Add your service account credentials to <code className="font-mono">.env.local</code> to
          start saving and reading meals. See the README for setup steps.
        </p>
      </div>
    </div>
  );
}
