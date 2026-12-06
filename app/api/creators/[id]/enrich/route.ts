import { apiViewer, errorResponse, messageOf, okResponse, apiStore } from "@/lib/api";
import { enrichCreatorContact } from "@/lib/creators/enrich";
import type { CreatorPatch } from "@/lib/store/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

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
  const lead = await store.getCreator(auth.viewer.userId, id);
  if (!lead) return errorResponse("Creator not found.", 404);

  try {
    const result = await enrichCreatorContact({
      profileUrl: lead.profileUrl,
      timeoutMs: 9_000,
      budgetMs: 20_000,
      maxLinkedPages: 2,
    });

    const website =
      result.website ?? (lead.platform === "newsletter" ? lead.profileUrl : null);

    const patch: CreatorPatch = {
      email: result.email,
      emailType: result.emailType,
      mxVerified: result.mxVerified,
      website,
      contactSourceUrl: result.contactSourceUrl,
      contactStatus: result.contactStatus,
    };

    const updated = await store.updateCreator(auth.viewer.userId, id, patch);

    return okResponse({
      creator: updated,
      result: {
        email: result.email,
        emailType: result.emailType,
        mxVerified: result.mxVerified,
        website,
        contactSourceUrl: result.contactSourceUrl,
        contactStatus: result.contactStatus,
        secondaryLinks: result.secondaryLinks,
        notes: result.notes,
      },
    });
  } catch (error) {
    return errorResponse(`Contact enrichment failed. ${messageOf(error)}`, 502);
  }
}
