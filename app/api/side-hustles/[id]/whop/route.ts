import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { pushSideHustleToWhop } from "@/lib/sideHustles/whop";
import { resolveCredential } from "@/lib/settings";
import type { SideHustleProject } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface WhopBody {
  price?: unknown;
  currency?: unknown;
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
  const project = await store.getSideHustle(auth.viewer.userId, id);
  if (!project) return errorResponse("Side hustle project not found.", 404);

  const body = (await readJsonBody<WhopBody>(request)) ?? {};
  const credential = await resolveCredential(auth.viewer.userId, "whop");

  try {
    const result = await pushSideHustleToWhop({
      project,
      apiKey: credential?.apiKey ?? null,
      price: body.price,
      currency: body.currency,
      fetchImpl: fetch,
    });

    const output = {
      ...(project.output ?? {}),
      whop: result.state,
    };

    const updated: SideHustleProject = await store.updateSideHustle(
      auth.viewer.userId,
      project.id,
      {
        output,
        status: result.published ? "published" : project.status,
        whopListingId: result.state.productId ?? project.whopListingId,
      },
    );

    return okResponse({
      project: updated,
      state: result.state,
      published: result.published,
      warning: result.state.status === "needs_attention" ? result.state.note : null,
    });
  } catch (error) {
    return errorResponse(`Whop push failed. ${messageOf(error)}`, 502);
  }
}
