import { apiViewer, errorResponse, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { isCreatorOutreachStatus } from "@/lib/types";
import { truncate } from "@/lib/text";
import type { CreatorPatch } from "@/lib/store/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PatchBody {
  outreachStatus?: unknown;
  projectId?: unknown;
  bioSnippet?: unknown;
  email?: unknown;
  website?: unknown;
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
  const lead = await store.getCreator(auth.viewer.userId, id);
  if (!lead) return errorResponse("Creator not found.", 404);

  const body = (await readJsonBody<PatchBody>(request)) ?? {};
  const patch: CreatorPatch = {};

  if (body.outreachStatus !== undefined) {
    if (!isCreatorOutreachStatus(body.outreachStatus)) {
      return errorResponse("Unknown outreach status.", 400);
    }
    patch.outreachStatus = body.outreachStatus;
  }

  if (body.projectId !== undefined) {
    if (body.projectId === null || body.projectId === "") {
      patch.projectId = null;
    } else if (typeof body.projectId === "string") {
      const project = await store.getProject(auth.viewer.userId, body.projectId);
      if (!project) return errorResponse("That ebook project was not found.", 400);
      patch.projectId = project.id;
    } else {
      return errorResponse("Invalid project.", 400);
    }
  }

  if (body.bioSnippet !== undefined) {
    if (typeof body.bioSnippet !== "string") return errorResponse("Invalid bio.", 400);
    patch.bioSnippet = truncate(body.bioSnippet, 400);
  }

  if (body.email !== undefined) {
    const raw = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (raw && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw)) {
      return errorResponse("That email address is not valid.", 400);
    }
    patch.email = raw || null;
    patch.emailType = raw ? "direct" : null;
    patch.mxVerified = false;
    patch.contactStatus = raw ? "unverified" : "dm_only";
  }

  if (body.website !== undefined) {
    const raw = typeof body.website === "string" ? body.website.trim() : "";
    if (raw && !/^https?:\/\//i.test(raw)) {
      return errorResponse("A website link must start with http:// or https://.", 400);
    }
    patch.website = raw ? raw.slice(0, 300) : null;
  }

  if (Object.keys(patch).length === 0) return errorResponse("Nothing to update.", 400);

  const updated = await store.updateCreator(auth.viewer.userId, id, patch);
  return okResponse({ creator: updated });
}

export async function DELETE(
  _request: Request,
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

  await store.deleteCreator(auth.viewer.userId, id);
  return okResponse({ deleted: id });
}
