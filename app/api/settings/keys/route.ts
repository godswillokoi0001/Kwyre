import { apiViewer, errorResponse, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { authConfigured } from "@/lib/auth";
import {
  KEYLESS_BANNER,
  isProviderId,
  listPublicKeys,
  providerMeta,
  removeProviderKey,
  saveProviderKey,
} from "@/lib/settings";
import { getStoreMode } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const keys = await listPublicKeys(auth.viewer.userId);
  return okResponse({
    keys,
    mode: getStoreMode(),
    supabaseAuth: authConfigured(),
    keylessBanner: KEYLESS_BANNER,
  });
}

interface SaveBody {
  provider?: unknown;
  apiKey?: unknown;
  accountId?: unknown;
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = await readJsonBody<SaveBody>(request);
  if (!isProviderId(body?.provider)) return errorResponse("Unknown provider.", 400);
  if (typeof body?.apiKey !== "string" || !body.apiKey.trim()) {
    return errorResponse("Paste an API key first.", 400);
  }

  const accountId = typeof body.accountId === "string" ? body.accountId.trim() : "";
  if (providerMeta(body.provider).needsAccountId && !accountId) {
    return errorResponse("This provider needs an Account ID as well as the API token.", 400);
  }

  await saveProviderKey(auth.viewer.userId, body.provider, body.apiKey, accountId || null);
  const keys = await listPublicKeys(auth.viewer.userId);
  return okResponse({ keys, saved: body.provider });
}

interface PatchBody {
  provider?: unknown;
  isActive?: unknown;
}

export async function PATCH(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = await readJsonBody<PatchBody>(request);
  if (!isProviderId(body?.provider)) return errorResponse("Unknown provider.", 400);
  if (typeof body?.isActive !== "boolean") {
    return errorResponse("Provide isActive (true or false).", 400);
  }

  const storeLookup1 = apiStore();

  if ("response" in storeLookup1) return storeLookup1.response;

  await storeLookup1.store.updateProviderKeyHealth(auth.viewer.userId, body.provider, {
    isActive: body.isActive,
  });
  const keys = await listPublicKeys(auth.viewer.userId);
  return okResponse({ keys, provider: body.provider, isActive: body.isActive });
}

export async function DELETE(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const provider = new URL(request.url).searchParams.get("provider");
  if (!isProviderId(provider)) return errorResponse("Unknown provider.", 400);

  await removeProviderKey(auth.viewer.userId, provider);
  const keys = await listPublicKeys(auth.viewer.userId);
  return okResponse({ keys, removed: provider });
}
