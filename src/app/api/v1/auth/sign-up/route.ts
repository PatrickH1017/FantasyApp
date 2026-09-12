// POST /api/v1/auth/sign-up { displayName, email, password } → 201 { token, expiresAt, user }
// The token is shown exactly once; the app stores it and sends `Authorization: Bearer <token>`.
import { z } from "zod";
import { api, readJson, unwrap } from "@/lib/api";
import { issueToken, loadSessionUser } from "@/lib/auth";
import { registerAccount } from "@/lib/services/accounts";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ displayName: z.unknown(), email: z.unknown(), password: z.unknown() });

export const POST = api(async (request) => {
  const body = await readJson(request, bodySchema);
  const { userId } = unwrap(await registerAccount(body));
  const [session, user] = await Promise.all([issueToken(userId), loadSessionUser(userId)]);
  return Response.json({ ...session, user }, { status: 201 });
});
