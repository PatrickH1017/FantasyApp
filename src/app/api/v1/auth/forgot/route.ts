// POST /api/v1/auth/forgot { email } → { sent: true }. Always "sent" for a valid-looking email
// (never reveals whether an account exists). The link in the email opens the website's
// /reset page, which works fine in the app's browser view.
import { z } from "zod";
import { api, readJson } from "@/lib/api";
import { requestPasswordReset } from "@/lib/actions/password-reset";

export const dynamic = "force-dynamic";

export const POST = api(async (request) => {
  const { email } = await readJson(request, z.object({ email: z.string() }));
  const form = new FormData();
  form.set("email", email);
  const result = await requestPasswordReset({}, form);
  if (result.error) return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ sent: true });
});
