// Plumbing for the /api/v1 JSON routes (the mobile app's API). Every route is wrapped in
// `api()` so errors come back as `{ error }` with a sensible status, bodies are validated
// with the same zod schemas the website uses, and auth is one call. Identity is the
// bearer token in `Authorization` — see getCurrentUser() in src/lib/auth.ts.
import "server-only";

import { ZodError, type ZodType } from "zod";
import { getCurrentUser, type SessionUser } from "@/lib/auth";
import { parseBearer } from "@/lib/bearer";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { firstIssueMessage } from "@/lib/validation";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function fail(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

/** Parses and validates a JSON body. Throws ApiError(400) with a human message. */
export async function readJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "Body must be JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, firstIssueMessage(parsed.error));
  return parsed.data;
}

export async function requireApiUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Sign in first.");
  return user;
}

/** The actions' short error codes → HTTP. Anything else is a human message → 400. */
const CODE_STATUS: Record<string, [number, string]> = {
  unauthorized: [401, "Sign in first."],
  not_found: [404, "Not found."],
  invalid: [400, "Invalid input."],
  self: [400, "You can't do that to your own account."],
  full: [409, "Your list of players is full."],
};

/** The moderation actions return human messages; these particular ones mean "not allowed". */
const FORBIDDEN_MESSAGES = new Set(["You can't delete that.", "You can't suspend that account."]);

/** Unwraps an action result: `{ ok: false, error }` becomes an HTTP error, otherwise data. */
export function unwrap<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (result.ok) return result as Extract<T, { ok: true }>;
  const error = String((result as { error?: unknown }).error ?? "Request failed.");
  if (FORBIDDEN_MESSAGES.has(error)) throw new ApiError(403, error);
  const [status, message] = CODE_STATUS[error] ?? [400, error];
  throw new ApiError(status, message);
}

type RouteContext = { params: Promise<Record<string, string>> };
type Handler = (request: Request, ctx: RouteContext) => Promise<Response>;

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * A write that rides on the website's session cookie must come from our own pages. The app
 * sends a bearer token and no cookie, so it is never affected; a browser always sends
 * `Origin` on a cross-site request, so a cookie-carrying write whose Origin isn't this
 * host is a forgery attempt (or a bug) either way. SameSite=Lax is the first line; this is
 * the second, so a future cookie-policy change can't quietly open CSRF on the JSON routes.
 */
function crossSiteCookieWrite(request: Request): boolean {
  if (READ_METHODS.has(request.method)) return false;
  if (parseBearer(request.headers.get("authorization"))) return false;
  if (!(request.headers.get("cookie") ?? "").includes(`${SESSION_COOKIE}=`)) return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
}

/** Wraps a route handler: consistent error responses, nothing leaks as a 500 stack. */
export function api(handler: Handler): Handler {
  return async (request, ctx) => {
    try {
      if (crossSiteCookieWrite(request)) throw new ApiError(403, "Cross-site request refused.");
      return await handler(request, ctx);
    } catch (err) {
      if (err instanceof ApiError) return fail(err.status, err.message);
      if (err instanceof ZodError) return fail(400, firstIssueMessage(err));
      console.error(`[api] ${request.method} ${new URL(request.url).pathname}`, err);
      return fail(500, "Something went wrong on our end.");
    }
  };
}

/** Query-string helper: `?limit=20` → 20, clamped; missing/garbage → the default. */
export function intParam(url: URL, name: string, fallback: number, max = 100): number {
  const n = Number.parseInt(url.searchParams.get(name) ?? "", 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
}
