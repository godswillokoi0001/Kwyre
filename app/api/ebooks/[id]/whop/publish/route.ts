import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { resolveCredential } from "@/lib/settings";
import { stageListing, buildListingDraft, publishWhopProduct } from "@/lib/whop/listing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

interface PublishBody {
  price?: unknown;
  currency?: unknown;
  mode?: unknown;
  title?: unknown;
  description?: unknown;
  accessNote?: unknown;
}

function cleanCopy(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s{2,}/g, " ").trim();
  return clean ? clean.slice(0, max) : null;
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
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);

  const body = (await readJsonBody<PublishBody>(request)) ?? {};
  const requestedMode = body.mode === "live" ? "live" : "preview";
  const [existing, kit] = await Promise.all([
    store.getWhopListing(auth.viewer.userId, id),
    store.getLaunchKit(auth.viewer.userId, id),
  ]);

  const draft = buildListingDraft(
    {
      ...project,
      corePromise: project.corePromise || kit?.days[0]?.objective || null,
    },
    project.outline,
    body.price,
    body.currency,
    {
      title: cleanCopy(body.title, 120) ?? existing?.title ?? null,
      description: cleanCopy(body.description, 4_000) ?? existing?.description ?? null,
      accessNote: cleanCopy(body.accessNote, 240) ?? existing?.accessNote ?? null,
    },
  );

  if (requestedMode === "preview") {
    const listing = await store.saveWhopListing(
      auth.viewer.userId,
      stageListing({
        projectId: project.id,
        draft,
        mode: "preview",
        status: "preview",
        existing,
        note:
          "Staged preview only. Nothing was sent to Whop. Add a Whop API key in Settings, then publish when you are ready.",
      }),
    );
    return okResponse({ listing, staged: true, published: false });
  }

  const credential = await resolveCredential(auth.viewer.userId, "whop");
  if (!credential) {
    const listing = await store.saveWhopListing(
      auth.viewer.userId,
      stageListing({
        projectId: project.id,
        draft,
        mode: "preview",
        status: "preview",
        existing,
        note:
          "No Whop API key is saved yet, so this is a staged preview. Add the key in Settings → Whop Store to publish for real.",
      }),
    );
    return okResponse({
      listing,
      staged: true,
      published: false,
      reason: "missing_key",
    });
  }

  try {
    const result = await publishWhopProduct({
      apiKey: credential.apiKey,
      draft,
      existingProductId: existing?.whopProductId ?? null,
      timeoutMs: 10_000,
    });

    if (!result.ok) {
      const listing = await store.saveWhopListing(
        auth.viewer.userId,
        stageListing({
          projectId: project.id,
          draft,
          mode: "preview",
          status: "needs_attention",
          existing,
          note: `${result.error} The listing is saved locally as a staged preview so nothing is lost.`,
        }),
      );
      return okResponse({
        listing,
        staged: true,
        published: false,
        reason: "whop_error",
        warning: result.error,
      });
    }

    const listing = await store.saveWhopListing(
      auth.viewer.userId,
      stageListing({
        projectId: project.id,
        draft,
        mode: "live",
        status: "published",
        existing,
        note: result.note,
        whopProductId: result.productId || null,
        storeUrl: result.storeUrl,
        checkoutUrl: result.checkoutUrl,
      }),
    );
    return okResponse({ listing, staged: false, published: true });
  } catch (error) {
    const listing = await store.saveWhopListing(
      auth.viewer.userId,
      stageListing({
        projectId: project.id,
        draft,
        mode: "preview",
        status: "needs_attention",
        existing,
        note: `Whop publishing failed: ${messageOf(error)}. Saved as a staged preview.`,
      }),
    );
    return okResponse({
      listing,
      staged: true,
      published: false,
      reason: "whop_error",
      warning: messageOf(error),
    });
  }
}
