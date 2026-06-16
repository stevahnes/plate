"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE, passcodeToken, getSessionRole } from "@/lib/auth";

const THIRTY_DAYS = 60 * 60 * 24 * 30;

export interface UnlockState {
  error?: string;
}

/** Verifies the submitted passcode and, on success, sets the auth cookie. */
export async function unlock(
  _prev: UnlockState,
  formData: FormData
): Promise<UnlockState> {
  const editPasscode = process.env.APP_PASSCODE;

  // No passcode configured → the app isn't locked; let everyone in.
  if (!editPasscode) redirect("/");

  const passcode = String(formData.get("passcode") ?? "");
  const fromRaw = String(formData.get("from") ?? "/");
  // Only allow internal redirects.
  const from = fromRaw.startsWith("/") && !fromRaw.startsWith("//") ? fromRaw : "/";

  let token: string | null = null;

  if (passcode === editPasscode) {
    token = await passcodeToken(editPasscode, "edit");
  } else {
    const viewPasscode = process.env.APP_VIEW_PASSCODE;
    if (viewPasscode && passcode === viewPasscode) {
      token = await passcodeToken(viewPasscode, "view");
    }
  }

  if (!token) {
    return { error: "Incorrect passcode. Try again." };
  }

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

/**
 * Reads the current session role from the auth cookie.
 * Returns null when no passcode is configured (open access).
 */
export async function getRole() {
  const editPasscode = process.env.APP_PASSCODE;
  if (!editPasscode) return null; // no lock → open access

  const store = await cookies();
  return getSessionRole(store.get(AUTH_COOKIE)?.value);
}
