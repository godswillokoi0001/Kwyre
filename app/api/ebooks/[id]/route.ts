import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import {
  buildDesignSpec,
  designSpecToArtDirection,
  readDesignSpec,
} from "@/lib/pdf/archetypes";
import { buildArtDirection, parseArtDirectionInput } from "@/lib/pdf/artDirection";
import { isVisualStyleId } from "@/lib/visuals/styles";
import {
  isDesignStatus,
  isEditorialArchetypeId,
  isPublicationBlueprintId,
  isThemeId,
} from "@/lib/types";
import type { ProjectPatch } from "@/lib/store/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PatchBody {
  title?: unknown;
  subtitle?: unknown;
  ideaId?: unknown;
  designTheme?: unknown;
  designArchetype?: unknown;
  designSpec?: unknown;
  designStatus?: unknown;
  autoLockDesign?: unknown;
  seed?: unknown;
  excludeArchetype?: unknown;
  excludeBlueprint?: unknown;
  authorName?: unknown;
  artDirection?: unknown;
  visualStyle?: unknown;
  selectedTopic?: unknown;
  targetBuyer?: unknown;
}

export async function PATCH(
  request: Request,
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

  const body = (await readJsonBody<PatchBody>(request)) ?? {};
  const patch: ProjectPatch = {};

  if (typeof body.title === "string" && body.title.trim()) {
    const currentOutline = project.outline;
    patch.outline = {
      title: body.title.trim().slice(0, 160),
      subtitle:
        typeof body.subtitle === "string"
          ? body.subtitle.trim().slice(0, 200)
          : currentOutline?.subtitle ?? "",
      target_buyer: currentOutline?.target_buyer ?? project.targetBuyer ?? "",
      core_promise: currentOutline?.core_promise ?? project.corePromise ?? "",
      chapters: currentOutline?.chapters ?? [],
    };
  } else if (typeof body.subtitle === "string") {
    const currentOutline = project.outline;
    if (currentOutline) {
      patch.outline = { ...currentOutline, subtitle: body.subtitle.trim().slice(0, 200) };
    }
  }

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

  if (body.targetBuyer !== undefined) {
    const cleanBuyer =
      typeof body.targetBuyer === "string"
        ? body.targetBuyer.replace(/\s+/g, " ").trim().slice(0, 200)
        : "";
    patch.targetBuyer = cleanBuyer || null;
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
    const artDirection = buildArtDirection(input, topicText || "editorial guide");
    if (!artDirection) return errorResponse("Unknown palette preset.", 400);
    patch.artDirection = artDirection;
  }

  if (body.designArchetype !== undefined) {
    if (!isEditorialArchetypeId(body.designArchetype)) {
      return errorResponse("Unknown editorial archetype.", 400);
    }
    patch.designArchetype = body.designArchetype;
  }

  if (body.designSpec !== undefined) {
    const parsedSpec = readDesignSpec(body.designSpec);
    if (!parsedSpec) return errorResponse("Invalid design specification.", 400);
    patch.designSpec = parsedSpec;
    patch.designArchetype = parsedSpec.archetype;
  }

  if (body.designStatus !== undefined) {
    if (!isDesignStatus(body.designStatus)) {
      return errorResponse("Invalid design status.", 400);
    }
    patch.designStatus = body.designStatus;
  }

  if (body.autoLockDesign === true) {
    const title = project.outline?.title || patch.selectedTopic || project.selectedTopic || "Untitled Edition";
    const subtitle = project.outline?.subtitle || project.corePromise || "";
    const niche = patch.selectedTopic ?? project.selectedTopic ?? project.nicheQuery ?? title;
    const topicText = [title, subtitle, niche].filter(Boolean).join(" ");
    const seed =
      typeof body.seed === "number" && Number.isFinite(body.seed)
        ? Math.max(0, Math.floor(body.seed))
        : 0;
    const excludeArchetype = isEditorialArchetypeId(body.excludeArchetype)
      ? body.excludeArchetype
      : null;
    const excludeBlueprint = isPublicationBlueprintId(body.excludeBlueprint)
      ? body.excludeBlueprint
      : null;
    const requestedArchetype = isEditorialArchetypeId(body.designArchetype)
      ? body.designArchetype
      : null;

    const spec = buildDesignSpec({
      topicText,
      title,
      subtitle,
      niche,
      seed,
      archetype: requestedArchetype,
      excludeArchetype,
      excludeBlueprint,
    });
    const art = designSpecToArtDirection(spec, topicText);
    patch.designSpec = spec;
    patch.designArchetype = spec.archetype;
    patch.artDirection = art;
    if (body.designStatus === undefined) {
      patch.designStatus = "designing";
    }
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
    const storeLookup1 = apiStore();
    if ("response" in storeLookup1) return storeLookup1.response;
    const deleted = await storeLookup1.store.deleteProject(auth.viewer.userId, id);
    if (!deleted) return errorResponse("Project not found.", 404);
    return okResponse({ deletedId: id });
  } catch (error) {
    return errorResponse(messageOf(error), 500);
  }
}
