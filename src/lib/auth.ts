export const AUTH_COOKIE = "pt_auth";

export type Role = "edit" | "view";

/** True when the app is locked (edit passcode is configured). */
export function isPasscodeConfigured(): boolean {
  return Boolean(process.env.APP_PASSCODE);
}

/**
 * Secret used to key the cookie token. Prefer `APP_AUTH_SECRET` (a strong,
 * server-side pepper); when unset we fall back to the passcode itself so the app
 * keeps working without a new required env var.
 */
function appAuthSecret(): string {
  return process.env.APP_AUTH_SECRET ?? process.env.APP_PASSCODE ?? "";
}

/** Memoized tokens — they're recomputed in proxy, layout, and every action. */
const tokenCache = new Map<string, Promise<string>>();

async function hmacHex(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Constant-time string compare (both sides are hex tokens). */
function timingSafeEqual(a: string, b: string): boolean {
  const ab = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

/**
 * Derives an opaque cookie token as HMAC-SHA256 (keyed by `APP_AUTH_SECRET` or
 * the passcode) over `plate::<role>::<passcode>` so the raw passcode is never
 * stored in the browser. The role is in the message so edit and view tokens are
 * always distinct. Uses Web Crypto (available in Edge and Node runtimes).
 */
export function passcodeToken(passcode: string, role: Role): Promise<string> {
  const key = `${role}::${passcode}`;
  let cached = tokenCache.get(key);
  if (!cached) {
    cached = hmacHex(`plate::${role}::${passcode}`, appAuthSecret());
    tokenCache.set(key, cached);
  }
  return cached;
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
    if (timingSafeEqual(cookieValue, editToken)) return "edit";
  }

  const viewPasscode = process.env.APP_VIEW_PASSCODE;
  if (viewPasscode) {
    const viewToken = await passcodeToken(viewPasscode, "view");
    if (timingSafeEqual(cookieValue, viewToken)) return "view";
  }

  return null;
}
