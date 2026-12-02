import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody } from "@/lib/api";
import { generateImageFromPool } from "@/lib/media/imagePool";
import {
  buildProductionSheet,
  buildSrt,
  buildStoryboardSvg,
  normalizeShortsScript,
  searchUnsplash,
  type ShortsScript,
} from "@/lib/sideHustles/shorts";
import { getImagePoolCredentials } from "@/lib/settings";
import { getStore } from "@/lib/store";
import type { SideHustleProject } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface AssembleBody {
  projectId?: unknown;
}

function storyboardDataUrl(scene: ShortsScript["scenes"][number], title: string): string {
  const svg = buildStoryboardSvg(scene, title);
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = (await readJsonBody<AssembleBody>(request)) ?? {};
  const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
  if (!projectId) return errorResponse("Generate a script first.", 400);

  const store = getStore();
  const project = await store.getSideHustle(auth.viewer.userId, projectId);
  if (!project || project.moduleType !== "shorts") {
    return errorResponse("Shorts project not found.", 404);
  }

  const output = (project.output ?? {}) as Record<string, unknown>;
  const rawScript = output.script;
  if (!rawScript || typeof rawScript !== "object") {
    return errorResponse("This project has no script yet. Generate the script first.", 400);
  }
  const input = (project.input ?? {}) as Record<string, unknown>;
  const script = normalizeShortsScript(rawScript, {
    topic: typeof input.topic === "string" ? input.topic : project.title,
    audience: typeof input.audience === "string" ? input.audience : "",
    angle: typeof input.angle === "string" ? input.angle : "",
  });

  const pool = await getImagePoolCredentials(auth.viewer.userId);

  try {
    const counts = { ai: 0, unsplash: 0, storyboard: 0 };
    const scenes = await Promise.all(
      script.scenes.map(async (scene) => {
        const generated = await generateImageFromPool({
          prompt: `${scene.visualPrompt}. Vertical 9:16 composition, cinematic natural light, absolutely no text, no letters, no logos, no watermark, no recognizable faces.`,
          width: 720,
          height: 1280,
          credentials: {
            nvidia: pool.nvidia,
            cloudflare: pool.cloudflare,
            huggingface: pool.huggingface,
            pollinations: pool.pollinations,
          },
          timeoutMs: 9_000,
        });
        if (generated.imageUrl && generated.source) {
          counts.ai += 1;
          return {
            ...scene,
            imageUrl: generated.imageUrl,
            imageSource: generated.source as "nvidia" | "flux" | "huggingface" | "pollinations",
          };
        }
        if (pool.unsplash) {
          const photo = await searchUnsplash({
            apiKey: pool.unsplash,
            query: scene.visualPrompt.slice(0, 120),
            timeoutMs: 7_000,
          });
          if (photo) {
            counts.unsplash += 1;
            return {
              ...scene,
              imageUrl: photo.url,
              imageSource: "unsplash" as const,
              imageCredit: `Photo by ${photo.photographer || "an Unsplash contributor"} on Unsplash`,
            };
          }
        }
        counts.storyboard += 1;
        return {
          ...scene,
          imageUrl: storyboardDataUrl(scene, script.title),
          imageSource: "storyboard" as const,
        };
      }),
    );

    const assembled: ShortsScript = { ...script, scenes };
    const srt = buildSrt(assembled);
    const productionSheet = buildProductionSheet(assembled);
    const nextOutput: Record<string, unknown> = {
      ...output,
      script: assembled,
      srt,
      productionSheet,
      visualCounts: counts,
      assembledAt: new Date().toISOString(),
    };

    const updated: SideHustleProject = await store.updateSideHustle(
      auth.viewer.userId,
      project.id,
      { status: "ready", output: nextOutput },
    );

    return okResponse({
      project: updated,
      counts,
      captionFile: "captions.srt",
      ffmpegHint: "MP4 rendering is available only when ffmpeg is installed on the host.",
    });
  } catch (error) {
    return errorResponse(`Shorts assembly failed. ${messageOf(error)}`, 502);
  }
}
