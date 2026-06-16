export const AUTH_COOKIE = "pt_auth";

export type Role = "edit" | "view";

/** True when the app is locked (edit passcode is configured). */
export function isPasscodeConfigured(): boolean {
  return Boolean(process.env.APP_PASSCODE);
}

/**
 * Derives an opaque cookie token from the passcode + role using SHA-256 so the
 * raw passcode is never stored in the browser. The role is baked into the hash
 * so edit and view tokens are always distinct even if both passcodes are the
 * same string. Uses the Web Crypto API (available in Edge and Node runtimes).
 */
export async function passcodeToken(passcode: string, role: Role): Promise<string> {
  const data = new TextEncoder().encode(`plate::${role}::${passcode}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Resolves which role the cookie represents, or null if it matches neither
 * configured passcode (unauthenticated / invalid token).
 */
export async function getSessionRole(cookieValue: string | undefined): Promise<Role | null> {
  if (!cookieValue) return null;

  const editPasscode = process.env.APP_PASSCODE;
  if (editPasscode) {
    const editToken = await passcodeToken(editPasscode, "edit");
    if (cookieValue === editToken) return "edit";
  }

  const viewPasscode = process.env.APP_VIEW_PASSCODE;
  if (viewPasscode) {
    const viewToken = await passcodeToken(viewPasscode, "view");
    if (cookieValue === viewToken) return "view";
  }

  return null;
}
