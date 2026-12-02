import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody } from "@/lib/api";
import { buildArtDirection, parseArtDirectionInput } from "@/lib/pdf/artDirection";
import { getStore } from "@/lib/store";
import { isVisualStyleId } from "@/lib/visuals/styles";
import { isThemeId } from "@/lib/types";
import type { ProjectPatch } from "@/lib/store/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PatchBody {
  ideaId?: unknown;
  designTheme?: unknown;
  authorName?: unknown;
  artDirection?: unknown;
  visualStyle?: unknown;
  selectedTopic?: unknown;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const store = getStore();
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);

  const body = (await readJsonBody<PatchBody>(request)) ?? {};
  const patch: ProjectPatch = {};

  if (typeof body.ideaId === "string" && body.ideaId.trim()) {
    const idea = project.research?.ideas.find(
      (item) => item.id === body.ideaId || item.topic === body.ideaId,
    );
    if (!idea) return errorResponse("That research angle is not in this project.", 400);
    patch.selectedTopic = idea.topic;
    patch.targetBuyer = idea.target_buyer;
    patch.corePromise = idea.core_promise;
    patch.beforeState = idea.before_state;
    patch.afterState = idea.after_state;
    patch.status = "researching";
  }

  if (typeof body.selectedTopic === "string" && body.selectedTopic.trim()) {
    patch.selectedTopic = body.selectedTopic.trim().slice(0, 200);
  }

  if (body.designTheme !== undefined) {
    if (!isThemeId(body.designTheme)) return errorResponse("Unknown design theme.", 400);
    patch.designTheme = body.designTheme;
  }

  if (body.authorName !== undefined) {
    const cleanAuthor =
      typeof body.authorName === "string"
        ? body.authorName.replace(/\s+/g, " ").trim().slice(0, 80)
        : "";
    patch.authorName = cleanAuthor || null;
  }

  if (body.visualStyle !== undefined) {
    if (!isVisualStyleId(body.visualStyle)) {
      return errorResponse("Unknown visual style.", 400);
    }
    patch.visualStyle = body.visualStyle;
  }

  if (body.artDirection !== undefined) {
    const input = parseArtDirectionInput(body.artDirection);
    if (!input) return errorResponse("Unknown palette preset.", 400);
    const topicText = [
      project.outline?.title,
      project.outline?.subtitle,
      patch.selectedTopic ?? project.selectedTopic,
      project.nicheQuery,
    ]
      .filter(Boolean)
      .join(" ");
    const artDirection = buildArtDirection(input, topicText || "field guide");
    if (!artDirection) return errorResponse("Unknown palette preset.", 400);
    patch.artDirection = artDirection;
  }

  if (Object.keys(patch).length === 0) {
    return errorResponse("Nothing to update.", 400);
  }

  const updated = await store.updateProject(auth.viewer.userId, id, patch);
  return okResponse({ project: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;

  try {
    const deleted = await getStore().deleteProject(auth.viewer.userId, id);
    if (!deleted) return errorResponse("Project not found.", 404);
    return okResponse({ deletedId: id });
  } catch (error) {
    return errorResponse(messageOf(error), 500);
  }
}
