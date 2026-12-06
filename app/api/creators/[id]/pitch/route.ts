import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { buildPitchPrompt, normalizePitch, PITCH_SYSTEM } from "@/lib/creators/pitch";
import { GatewayUnavailableError, LLMGateway } from "@/lib/llm/gateway";
import { getGatewayKeys } from "@/lib/settings";
import type { CreatorPitch } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

interface PitchBody {
  projectId?: unknown;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const lead = await store.getCreator(auth.viewer.userId, id);
  if (!lead) return errorResponse("Creator not found.", 404);

  const body = (await readJsonBody<PitchBody>(request)) ?? {};
  const requestedId =
    typeof body.projectId === "string" && body.projectId.trim()
      ? body.projectId.trim()
      : lead.projectId;
  if (!requestedId) {
    return errorResponse("Link this creator to an ebook project before writing a pitch.", 400);
  }

  const project = await store.getProject(auth.viewer.userId, requestedId);
  if (!project) return errorResponse("That ebook project was not found.", 404);

  const [profile, listing] = await Promise.all([
    store.getVoiceProfile(auth.viewer.userId, project.id),
    store.getWhopListing(auth.viewer.userId, project.id),
  ]);

  const gateway = new LLMGateway({
    keys: await getGatewayKeys(auth.viewer.userId),
    log: (entry) => store.logExecution(auth.viewer.userId, entry),
    maxAttempts: 3,
    attemptTimeoutMs: 11_000,
  });
  if (!gateway.configured) {
    return errorResponse(
      "Pitch writing needs at least one free AI key. Add Google AI Studio, Cerebras, or Groq in Settings.",
      400,
    );
  }

  const allowedUrls = [listing?.checkoutUrl, listing?.storeUrl, project.pdfPublicUrl].filter(
    (value): value is string => typeof value === "string" && value.startsWith("http"),
  );

  try {
    const { data, result } = await gateway.completeJSON<unknown>({
      taskName: "write",
      system: PITCH_SYSTEM,
      prompt: buildPitchPrompt({
        lead,
        project,
        outline: project.outline,
        profile,
        storeUrl: listing?.checkoutUrl ?? listing?.storeUrl ?? project.pdfPublicUrl ?? null,
      }),
      maxTokens: 1_600,
      timeoutMs: 12_000,
      projectId: project.id,
    });

    const pitch = normalizePitch(data, {
      projectId: project.id,
      allowedUrls,
      provider: result.provider,
      model: result.model,
    });

    const persisted: CreatorPitch = {
      projectId: pitch.projectId,
      emailSubject: pitch.emailSubject,
      emailBody: pitch.emailBody,
      followUpSubject: pitch.followUpSubject,
      followUpBody: pitch.followUpBody,
      dmMessage: pitch.dmMessage,
      provider: pitch.provider,
      model: pitch.model,
      generatedAt: pitch.generatedAt,
    };
    const updated = await store.updateCreator(auth.viewer.userId, id, {
      pitch: persisted,
      projectId: project.id,
    });

    return okResponse({ creator: updated, pitch: persisted, provider: result.provider, model: result.model });
  } catch (error) {
    if (error instanceof GatewayUnavailableError) {
      return errorResponse(error.message, 503, { attempts: error.attempts });
    }
    return errorResponse(`Pitch generation failed. ${messageOf(error)}`, 502);
  }
}
