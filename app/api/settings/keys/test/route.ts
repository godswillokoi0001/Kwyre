import { apiViewer, errorResponse, okResponse, readJsonBody } from "@/lib/api";
import {
  isProviderId,
  listPublicKeys,
  recordKeyTest,
  resolveCredential,
} from "@/lib/settings";
import { probeProvider } from "@/lib/settings/probe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = await readJsonBody<{ provider?: unknown }>(request);
  if (!isProviderId(body?.provider)) return errorResponse("Unknown provider.", 400);

  const credential = await resolveCredential(auth.viewer.userId, body.provider);
  if (!credential) return errorResponse("No key is saved for this provider.", 400);

  const result = await probeProvider({
    provider: body.provider,
    apiKey: credential.apiKey,
    accountId: credential.accountId,
  });

  const status = result.ok
    ? `ok: ${result.status}`
    : `failed: ${result.status}${result.detail ? ` — ${result.detail}` : ""}`;
  await recordKeyTest(auth.viewer.userId, body.provider, status);

  return okResponse({
    provider: body.provider,
    ok: result.ok,
    status: result.status,
    detail: result.detail ?? null,
    keys: await listPublicKeys(auth.viewer.userId),
  });
}
