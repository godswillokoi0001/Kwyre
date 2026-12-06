import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { canonicalProfileUrl, creatorProfileFromUrl } from "@/lib/creators/url";
import { scoreNicheFit } from "@/lib/creators/discover";
import { isCreatorPlatform, isCreatorOutreachStatus } from "@/lib/types";
import { truncate } from "@/lib/text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const contact = url.searchParams.get("contact");
  const projectId = url.searchParams.get("projectId");

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  let creators = await store.listCreators(auth.viewer.userId);
  if (status && isCreatorOutreachStatus(status)) {
    creators = creators.filter((lead) => lead.outreachStatus === status);
  }
  if (contact === "email") creators = creators.filter((lead) => Boolean(lead.email));
  if (contact === "dm") creators = creators.filter((lead) => !lead.email);
  if (projectId) creators = creators.filter((lead) => lead.projectId === projectId);

  return okResponse({ creators, mode: store.mode });
}

interface ManualCreatorBody {
  profileUrl?: unknown;
  name?: unknown;
  handle?: unknown;
  platform?: unknown;
  niche?: unknown;
  bioSnippet?: unknown;
  projectId?: unknown;
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = (await readJsonBody<ManualCreatorBody>(request)) ?? {};
  const rawUrl = typeof body.profileUrl === "string" ? body.profileUrl.trim() : "";
  if (!rawUrl) return errorResponse("Paste a public creator profile URL.", 400);

  const ref = creatorProfileFromUrl(rawUrl, { allowWebsite: true });
  if (!ref) {
    return errorResponse(
      "That is not a public creator profile. Use an Instagram, TikTok, YouTube, newsletter, or website profile URL.",
      400,
    );
  }

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const niche = typeof body.niche === "string" ? body.niche.trim().slice(0, 160) : "";
  let projectId: string | null = null;
  if (typeof body.projectId === "string" && body.projectId.trim()) {
    const project = await store.getProject(auth.viewer.userId, body.projectId.trim());
    if (!project) return errorResponse("That ebook project was not found.", 400);
    projectId = project.id;
  }

  const handle =
    typeof body.handle === "string" && body.handle.trim()
      ? truncate(body.handle.trim(), 80)
      : ref.handle;
  const platform =
    typeof body.platform === "string" && isCreatorPlatform(body.platform)
      ? body.platform
      : ref.platform;
  const name =
    typeof body.name === "string" && body.name.trim()
      ? truncate(body.name.trim(), 120)
      : ref.handle;
  const bioSnippet = typeof body.bioSnippet === "string" ? truncate(body.bioSnippet.trim(), 400) : "";

  try {
    const lead = await store.createCreator(auth.viewer.userId, {
      projectId,
      name,
      handle,
      platform,
      profileUrl: canonicalProfileUrl(ref.profileUrl) || ref.profileUrl,
      bioSnippet,
      niche,
      followerHint: null,
      followerCount: null,
      fitScore: scoreNicheFit(niche, { title: name, snippet: bioSnippet, handle }),
      email: null,
      emailType: null,
      mxVerified: false,
      website: null,
      contactSourceUrl: null,
      contactStatus: "dm_only",
      discoveredVia: "manual",
    });
    return okResponse({ creator: lead }, 201);
  } catch (error) {
    return errorResponse(messageOf(error), 400);
  }
}
