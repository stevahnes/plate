"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { KeyRound, Loader2, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { unlock, type UnlockState } from "@/app/actions/auth";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
      Unlock
    </Button>
  );
}

export function UnlockForm({ from }: { from: string }) {
  const [state, formAction] = useActionState<UnlockState, FormData>(unlock, {});

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="from" value={from} />
      <div className="space-y-1.5">
        <Input
          name="passcode"
          type="password"
          inputMode="numeric"
          autoFocus
          autoComplete="current-password"
          placeholder="Enter passcode"
          aria-label="Passcode"
          className="h-12 text-center text-lg tracking-widest"
        />
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      </div>
      <SubmitButton />
    </form>
  );
}

export function UnlockIcon() {
  return (
    <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
      <LockKeyhole className="size-7" />
    </span>
  );
}
