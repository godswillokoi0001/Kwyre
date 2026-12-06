import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { apiViewer, errorResponse, messageOf, okResponse, apiStore } from "@/lib/api";
import { decodeDataUrl } from "@/lib/sideHustles/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

function ffmpegVersion(): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("ffmpeg", ["-version"], { timeout: 3_000 }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function renderMp4(args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      "ffmpeg",
      args,
      { timeout: 18_000, maxBuffer: 60_000_000, encoding: "buffer" },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(Buffer.isBuffer(stdout) ? stdout : Buffer.from(String(stdout)));
      },
    );
  });
}

export async function GET() {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  try {
    await ffmpegVersion();
    return okResponse({
      available: true,
      note: "ffmpeg is installed. Renders a 4-second-per-scene 1080×1920 MP4 from assembled stills.",
    });
  } catch {
    return okResponse({
      available: false,
      note: "ffmpeg is not installed on this host, so the in-browser 9:16 preview and downloadable pack are used instead. Nothing crashes.",
    });
  }
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  let available = true;
  try {
    await ffmpegVersion();
  } catch {
    available = false;
  }
  if (!available) {
    return errorResponse(
      "MP4 rendering needs ffmpeg on the host. This deployment does not have it, so use the browser preview or the downloadable ZIP pack instead.",
      501,
    );
  }

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) return errorResponse("Open a Shorts project first.", 400);

  const storeLookup1 = apiStore();

  if ("response" in storeLookup1) return storeLookup1.response;

  const project = await storeLookup1.store.getSideHustle(auth.viewer.userId, id);
  if (!project || project.moduleType !== "shorts") {
    return errorResponse("Shorts project not found.", 404);
  }

  const scenes = Array.isArray(project.output?.scenes) ? project.output?.scenes : [];
  const images = (scenes as { imageUrl?: unknown }[])
    .map((scene) => (typeof scene.imageUrl === "string" ? scene.imageUrl : ""))
    .map((url) => (url.startsWith("data:") ? decodeDataUrl(url) : null))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .slice(0, 6);
  if (images.length === 0) {
    return errorResponse("Assemble the scene visuals first.", 400);
  }

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kwyre-short-"));
  try {
    const lines: string[] = [];
    for (const [index, image] of images.entries()) {
      const ext = image.mime.includes("png") ? "png" : "jpg";
      const file = path.join(dir, `scene-${index + 1}.${ext}`);
      await fs.writeFile(file, image.buffer);
      lines.push(`file '${file}'`, "duration 4");
    }
    lines.push(`file '${path.join(dir, `scene-${images.length}.${images[images.length - 1].mime.includes("png") ? "png" : "jpg"}`)}'`);

    const listFile = path.join(dir, "list.txt");
    await fs.writeFile(listFile, `${lines.join("\n")}\n`, "utf8");
    const output = path.join(dir, "short.mp4");

    const mp4 = await renderMp4([
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,
      "-vf",
      "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x111214,format=yuv420p",
      "-r",
      "30",
      "-shortest",
      output,
    ]);

    return new Response(new Uint8Array(mp4), {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Disposition": `attachment; filename="short-${project.id.slice(0, 8)}.mp4"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(`MP4 render failed. ${messageOf(error)}`, 502);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
