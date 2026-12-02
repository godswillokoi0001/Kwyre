import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody } from "@/lib/api";
import { emptySearchWarning } from "@/lib/search/warnings";
import { searchListingIdeas } from "@/lib/sideHustles/ideas";
import { getSearchKeys } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface IdeasBody {
  location?: unknown;
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = (await readJsonBody<IdeasBody>(request)) ?? {};
  const location = typeof body.location === "string" ? body.location.trim().slice(0, 120) : "";
  if (location.length < 2) {
    return errorResponse("Add a city or location first.", 400);
  }

  try {
    const keys = await getSearchKeys(auth.viewer.userId);
    const result = await searchListingIdeas(location, keys);
    return okResponse({
      ...result,
      location,
      warning: emptySearchWarning(keys, result.ideas.length),
    });
  } catch (error) {
    return errorResponse(`Listing ideas search failed. ${messageOf(error)}`, 502);
  }
}
