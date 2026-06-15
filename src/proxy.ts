import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, passcodeToken } from "@/lib/auth";

export async function proxy(req: NextRequest) {
  const passcode = process.env.APP_PASSCODE;

  // No passcode configured → app is unlocked.
  if (!passcode) return NextResponse.next();

  const cookie = req.cookies.get(AUTH_COOKIE)?.value;
  const expected = await passcodeToken(passcode);

  if (cookie && cookie === expected) {
    return NextResponse.next();
  }

  const url = req.nextUrl.clone();
  url.pathname = "/unlock";
  url.search = "";
  if (req.nextUrl.pathname !== "/") {
    url.searchParams.set("from", req.nextUrl.pathname + req.nextUrl.search);
  }
  return NextResponse.redirect(url);
}

export const config = {
  // Protect everything except Next internals, static assets, and the unlock page.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|unlock|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
