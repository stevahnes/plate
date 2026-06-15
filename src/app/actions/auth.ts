"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE, passcodeToken } from "@/lib/auth";

const THIRTY_DAYS = 60 * 60 * 24 * 30;

export interface UnlockState {
  error?: string;
}

/** Verifies the submitted passcode and, on success, sets the auth cookie. */
export async function unlock(
  _prev: UnlockState,
  formData: FormData
): Promise<UnlockState> {
  const expected = process.env.APP_PASSCODE;

  // No passcode configured → the app isn't locked; let everyone in.
  if (!expected) redirect("/");

  const passcode = String(formData.get("passcode") ?? "");
  const fromRaw = String(formData.get("from") ?? "/");
  // Only allow internal redirects.
  const from = fromRaw.startsWith("/") && !fromRaw.startsWith("//") ? fromRaw : "/";

  if (passcode !== expected) {
    return { error: "Incorrect passcode. Try again." };
  }

  const token = await passcodeToken(expected);
  const store = await cookies();
  store.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: THIRTY_DAYS,
  });

  redirect(from === "/unlock" ? "/" : from);
}

/** Clears the auth cookie and returns to the unlock screen. */
export async function lock(): Promise<void> {
  const store = await cookies();
  store.delete(AUTH_COOKIE);
  redirect("/unlock");
}
