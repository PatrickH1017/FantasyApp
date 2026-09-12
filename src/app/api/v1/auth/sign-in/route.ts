// POST /api/v1/auth/sign-in { email, password } → { token, expiresAt, user }
import { z } from "zod";
import { api, readJson, unwrap } from "@/lib/api";
import { issueToken, loadSessionUser } from "@/lib/auth";
import { authenticate } from "@/lib/services/accounts";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ email: z.unknown(), password: z.unknown() });

export const POST = api(async (request) => {
  const body = await readJson(request, bodySchema);
  const { userId } = unwrap(await authenticate(body));
  const [session, user] = await Promise.all([issueToken(userId), loadSessionUser(userId)]);
  return Response.json({ ...session, user });
});
