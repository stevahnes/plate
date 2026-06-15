export const AUTH_COOKIE = "pt_auth";

/** True when a passcode has been configured via the APP_PASSCODE env var. */
export function isPasscodeConfigured(): boolean {
  return Boolean(process.env.APP_PASSCODE);
}

/**
 * Derives an opaque cookie token from the passcode using SHA-256 so the raw
 * passcode is never stored in the browser. Uses the Web Crypto API, which is
 * available in both the Edge (middleware) and Node (server action) runtimes.
 */
export async function passcodeToken(passcode: string): Promise<string> {
  const data = new TextEncoder().encode(`plate::${passcode}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
