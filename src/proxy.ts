import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, verifyToken } from "@/lib/auth";

export async function proxy(req: NextRequest) {
  const editPasscode = process.env.APP_PASSCODE;

  // No passcode configured → app is unlocked.
  if (!editPasscode) return NextResponse.next();

  const cookie = req.cookies.get(AUTH_COOKIE)?.value;

  if (cookie) {
    if (await verifyToken(cookie, editPasscode, "edit")) return NextResponse.next();

    const viewPasscode = process.env.APP_VIEW_PASSCODE;
    if (viewPasscode && (await verifyToken(cookie, viewPasscode, "view"))) {
      return NextResponse.next();
    }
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
