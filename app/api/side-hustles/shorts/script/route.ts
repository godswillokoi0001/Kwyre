import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { LLMGateway } from "@/lib/llm/gateway";
import { emptySearchWarning } from "@/lib/search/warnings";
import { ideaTitles, searchAngleSignals } from "@/lib/sideHustles/ideas";
import {
  buildShortsOutreach,
  buildShortsPrompt,
  buildShortsTitle,
  fallbackShortsScript,
  normalizeShortsScript,
  SHORTS_SYSTEM,
  type ShortsInput,
} from "@/lib/sideHustles/shorts";
import { getGatewayKeys, getSearchKeys } from "@/lib/settings";
import type { SideHustleProject } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface ScriptBody {
  topic?: unknown;
  audience?: unknown;
  angle?: unknown;
  projectId?: unknown;
}

async function bounded<T>(promise: Promise<T>, fallback: T, ms: number): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = (await readJsonBody<ScriptBody>(request)) ?? {};
  const input: ShortsInput = {
    topic: typeof body.topic === "string" ? body.topic.trim().slice(0, 140) : "",
    audience: typeof body.audience === "string" ? body.audience.trim().slice(0, 140) : "",
    angle: typeof body.angle === "string" ? body.angle.trim().slice(0, 180) : "",
  };
  if (input.topic.length < 3) return errorResponse("Add a topic for the Short.", 400);

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const existing =
    typeof body.projectId === "string" && body.projectId.trim()
      ? await store.getSideHustle(auth.viewer.userId, body.projectId.trim())
      : null;
  if (existing && existing.moduleType !== "shorts") {
    return errorResponse("That project belongs to a different studio.", 400);
  }

  const searchKeys = await getSearchKeys(auth.viewer.userId);
  const signals = await bounded(
    searchAngleSignals(input.topic, input.audience, searchKeys),
    { ideas: [], providers: [] },
    4_500,
  );
  const signalTitles = ideaTitles(signals.ideas);

  let script = fallbackShortsScript(input);
  let source: "ai" | "template" = "template";
  let note = "No AI key configured, so the script was built from your topic at $0.";

  const gateway = new LLMGateway({
    keys: await getGatewayKeys(auth.viewer.userId),
    log: (entry) => store.logExecution(auth.viewer.userId, entry),
    maxAttempts: 3,
    attemptTimeoutMs: 9_000,
  });

  if (gateway.configured) {
    try {
      const { data } = await gateway.completeJSON<unknown>({
        taskName: "write",
        system: SHORTS_SYSTEM,
        prompt: buildShortsPrompt(input, signalTitles),
        maxTokens: 1_200,
        timeoutMs: 10_000,
        projectId: existing?.id ?? null,
      });
      script = normalizeShortsScript(data, input);
      source = "ai";
      note = "Script written by your configured AI engine, with timings recomputed.";
    } catch (error) {
      note = `AI script was unavailable (${messageOf(error)}). A keyless 6-scene draft was built instead.`;
    }
  }

  try {
    const title = existing?.title || buildShortsTitle(input.topic);
    const previousOutput = (existing?.output ?? {}) as Record<string, unknown>;
    const output: Record<string, unknown> = {
      ...previousOutput,
      script,
      scriptSource: source,
      scriptNote: note,
      searchSignals: signals.ideas,
      searchProviders: signals.providers,
      generatedAt: new Date().toISOString(),
    };
    const outreachCopy = buildShortsOutreach(script);

    const project: SideHustleProject = existing
      ? await store.updateSideHustle(auth.viewer.userId, existing.id, {
          title,
          status: "ready",
          input: { ...input },
          output,
          outreachCopy,
        })
      : await store
          .createSideHustle(auth.viewer.userId, {
            moduleType: "shorts",
            title,
            input: { ...input },
          })
          .then((created) =>
            store.updateSideHustle(auth.viewer.userId, created.id, {
              status: "ready",
              output,
              outreachCopy,
            }),
          );

    return okResponse({
      project,
      source,
      note,
      warning: emptySearchWarning(searchKeys, signals.ideas.length),
      signals: signals.ideas,
    });
  } catch (error) {
    return errorResponse(`Shorts script failed. ${messageOf(error)}`, 502);
  }
}
