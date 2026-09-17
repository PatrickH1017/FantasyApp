// GET /api/v1/me/rules?playerId=<id>   (bearer) → { kinds, rules }  (omit playerId = rules for all your players)
// PUT /api/v1/me/rules { playerId: string | null, type, enabled, threshold? } → { enabled, threshold }
// `kinds` lists every rule type with its label and default threshold, so the app can
// render the same settings panel the website has without hard-coding them.
import { z } from "zod";
import { api, readJson, requireApiUser, unwrap } from "@/lib/api";
import { setNotificationRule } from "@/lib/actions/notifications";
import { RULE_KINDS, RULE_TYPES } from "@/lib/notifications/rules";
import { listNotificationRules } from "@/lib/queries/notifications";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => {
  const user = await requireApiUser();
  const playerId = new URL(request.url).searchParams.get("playerId");
  const rules = await listNotificationRules(user.id, playerId || null);
  return Response.json({ kinds: RULE_KINDS, rules });
});

const putSchema = z.object({
  playerId: z.string().min(1).nullable(),
  type: z.enum(RULE_TYPES),
  enabled: z.boolean(),
  threshold: z.number().int().positive().optional(),
});

export const PUT = api(async (request) => {
  await requireApiUser();
  const body = await readJson(request, putSchema);
  const result = unwrap(await setNotificationRule(body));
  return Response.json({ enabled: result.enabled, threshold: result.threshold });
});
