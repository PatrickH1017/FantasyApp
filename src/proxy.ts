// Sliding session: every page visit re-issues the session cookie with a fresh expiry, so
// someone who keeps using the site is never logged out by the calendar. The matching
// database row is extended lazily in getCurrentUser() (src/lib/auth.ts).
//
// Only GET navigations are touched — Server Actions (POST) manage the cookie themselves
// (sign-in sets it, sign-out deletes it) and must not be overridden here.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions, sessionExpiry } from "@/lib/session-cookie";

export function proxy(request: NextRequest) {
  if (request.method !== "GET") return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return NextResponse.next();

  const response = NextResponse.next();
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(sessionExpiry()));
  return response;
}

export const config = {
  // Pages only — skip static assets, images, and the cron endpoints.
  matcher: ["/((?!_next/|favicon.ico|api/sync/).*)"],
};
