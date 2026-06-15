import { CircleAlert } from "lucide-react";

export function ErrorBanner({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div className="mb-5 flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-medium">Couldn&apos;t reach Google Sheets.</p>
        <p className="opacity-90">{error}</p>
      </div>
    </div>
  );
}
