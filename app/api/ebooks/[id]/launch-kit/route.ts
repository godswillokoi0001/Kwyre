import { apiViewer, errorResponse, messageOf, okResponse, apiStore } from "@/lib/api";
import {
  buildLaunchKitPrompt,
  normalizeLaunchKit,
  LAUNCH_SYSTEM,
} from "@/lib/launch/launchKit";
import { GatewayUnavailableError, LLMGateway } from "@/lib/llm/gateway";
import { getGatewayKeys } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const storeLookup = apiStore();
  if ("response" in storeLookup) return storeLookup.response;
  const store = storeLookup.store;
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);
  if (!project.outline) {
    return errorResponse("Plan the outline before building a launch kit.", 400);
  }

  const [profile, listing] = await Promise.all([
    store.getVoiceProfile(auth.viewer.userId, id),
    store.getWhopListing(auth.viewer.userId, id),
  ]);
  const idea =
    project.research?.ideas.find((item) => item.topic === project.selectedTopic) ??
    project.research?.ideas[0];
  const sources = idea?.verified_sources ?? [];

  const gateway = new LLMGateway({
    keys: await getGatewayKeys(auth.viewer.userId),
    log: (entry) => store.logExecution(auth.viewer.userId, entry),
    maxAttempts: 3,
    attemptTimeoutMs: 11_000,
  });
  if (!gateway.configured) {
    return errorResponse(
      "The launch kit needs at least one free AI key. Add Google AI Studio, Cerebras, or Groq in Settings.",
      400,
    );
  }

  try {
    const { data, result } = await gateway.completeJSON<unknown>({
      taskName: "plan",
      system: LAUNCH_SYSTEM,
      prompt: buildLaunchKitPrompt({
        project,
        outline: project.outline,
        profile,
        sources,
        productUrl: listing?.checkoutUrl ?? listing?.storeUrl ?? null,
        price: listing?.price ?? null,
        currency: listing?.currency ?? null,
      }),
      maxTokens: 3_900,
      timeoutMs: 14_000,
      projectId: project.id,
    });

    const kit = normalizeLaunchKit(
      data,
      {
        projectId: project.id,
        voiceHandle: profile?.handle ?? "",
        sources,
        productUrl: listing?.checkoutUrl ?? listing?.storeUrl ?? null,
      },
      { provider: result.provider, model: result.model },
    );
    const { restoredDays, ...persisted } = kit;
    const saved = await store.saveLaunchKit(auth.viewer.userId, persisted);

    return okResponse({
      kit: saved,
      restoredDays,
      provider: result.provider,
      model: result.model,
      latencyMs: result.latencyMs,
    });
  } catch (error) {
    if (error instanceof GatewayUnavailableError) {
      return errorResponse(error.message, 503, { attempts: error.attempts });
    }
    return errorResponse(`Launch kit generation failed. ${messageOf(error)}`, 502);
  }
}
