// POST /api/v1/auth/sign-out (bearer) → 204. Revokes this token only; other devices stay signed in.
import { headers } from "next/headers";
import { api } from "@/lib/api";
import { revokeToken } from "@/lib/auth";
import { parseBearer } from "@/lib/bearer";

export const dynamic = "force-dynamic";

export const POST = api(async () => {
  const token = parseBearer((await headers()).get("authorization"));
  if (token) await revokeToken(token);
  return new Response(null, { status: 204 });
});
