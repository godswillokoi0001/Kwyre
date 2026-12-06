import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { checkTopicDrift } from "@/lib/ebooks/topicGuard";
import {
  GatewayFormatError,
  GatewayRefusalError,
  GatewayUnavailableError,
  LLMGateway,
} from "@/lib/llm/gateway";
import { getGatewayKeys } from "@/lib/settings";
import {
  buildTitlePrompt,
  normalizeTitleCandidates,
} from "@/lib/titles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

interface TitleRequest {
  mode?: unknown;
  previousTitles?: unknown;
}

const TITLE_CANDIDATES_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  properties: {
    candidates: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          subtitle: { type: "STRING" },
          formula: { type: "STRING" },
          scores: {
            type: "OBJECT",
            properties: {
              curiosity: { type: "INTEGER" },
              buyDesire: { type: "INTEGER" },
              specificity: { type: "INTEGER" },
            },
            required: ["curiosity", "buyDesire", "specificity"],
          },
          rationale: { type: "STRING" },
        },
        required: ["title", "subtitle", "formula", "scores", "rationale"],
      },
    },
  },
  required: ["candidates"],
};

function isRecord(value: unknown): value is TitleRequest {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validatePreviousTitles(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 10) return null;
  const titles: string[] = [];
  for (const title of value) {
    if (typeof title !== "string" || title.trim().length < 3 || title.trim().length > 120) {
      return null;
    }
    titles.push(title.trim());
  }
  return titles;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const rawBody = await readJsonBody<unknown>(request);
  if (rawBody !== null && !isRecord(rawBody)) {
    return errorResponse("The title request must be a JSON object.", 400);
  }
  const body = rawBody ?? {};
  const mode = body.mode === undefined ? "generate" : body.mode;
  if (mode !== "generate" && mode !== "sharper") {
    return errorResponse("Choose generate or sharper as the title mode.", 400);
  }
  const previousTitles = validatePreviousTitles(body.previousTitles);
  if (!previousTitles) return errorResponse("Previous titles must be a list of up to ten titles.", 400);
  if (mode === "sharper" && previousTitles.length === 0) {
    return errorResponse("Provide previous titles to regenerate sharper candidates.", 400);
  }

  const { id } = await context.params;
  const storeLookup = apiStore();
  if ("response" in storeLookup) return storeLookup.response;
  const store = storeLookup.store;
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);
  if (!project.selectedTopic) {
    return errorResponse("Choose a research angle before opening the Title Lab.", 400);
  }

  const idea = project.research?.ideas.find((item) => item.topic === project.selectedTopic);
  if (!idea) return errorResponse("The selected research angle is unavailable.", 400);

  const gateway = new LLMGateway({
    keys: await getGatewayKeys(auth.viewer.userId),
    log: (entry) => store.logExecution(auth.viewer.userId, entry),
    maxAttempts: 4,
  });
  if (!gateway.configured) {
    return errorResponse(
      "Title generation needs at least one free AI key. Add Google AI Studio, Cerebras, or Groq in Settings.",
      400,
    );
  }

  try {
    const { data } = await gateway.completeJSON({
      taskName: "plan",
      system:
        "You are a sharp nonfiction title editor. Create accurate buyer-specific ebook title and subtitle pairs strictly anchored to the supplied topic only. Never substitute another topic or refuse silently. Return valid JSON only.",
      prompt: buildTitlePrompt({
        idea,
        sharper: mode === "sharper",
        previousTitles,
      }),
      maxTokens: 3_200,
      responseSchema: TITLE_CANDIDATES_SCHEMA,
      thinkingLevel: "LOW",
      maxJsonProviderAttempts: 3,
      validateJSON: (value) => {
        const candidates = normalizeTitleCandidates(value, previousTitles);
        const drift = checkTopicDrift({
          expectedTopic: project.selectedTopic ?? idea.topic,
          nicheSeed: project.nicheQuery,
          targetBuyer: idea.target_buyer,
          generatedText: candidates
            .map((c) => `${c.title} ${c.subtitle} ${c.rationale}`)
            .join(" "),
          candidateTitles: candidates.map((c) => c.title),
        });
        if (drift.drifted) {
          throw new Error(drift.reason);
        }
        return candidates;
      },
      projectId: project.id,
    });
    return okResponse({ candidates: data });
  } catch (error) {
    if (error instanceof GatewayRefusalError) {
      return errorResponse(error.message, 422, { refused: true, attempts: error.attempts });
    }
    if (error instanceof GatewayUnavailableError) {
      return errorResponse(error.message, 503, { attempts: error.attempts });
    }
    if (error instanceof GatewayFormatError) {
      return errorResponse(
        `The title editor drifted or returned malformed JSON across providers. ${error.message}`,
        422,
      );
    }
    return errorResponse(messageOf(error), 422);
  }
}
