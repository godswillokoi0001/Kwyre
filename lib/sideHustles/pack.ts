import type { SideHustleProject } from "@/lib/types";
import { slugify } from "@/lib/text";
import { renderAdFramePng, type AdFormat } from "./ads";
import { decodeDataUrl } from "./media";
import { buildZip, type ZipEntry } from "./zip";

interface PhotoEntry {
  before?: unknown;
  after?: unknown;
}

interface AdFrameStored {
  svg?: unknown;
  width?: unknown;
  height?: unknown;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function outreachText(project: SideHustleProject): string {
  const outreach = project.outreachCopy;
  if (!outreach) return "No outreach copy saved yet.\n";
  return `Subject: ${outreach.subject}\n\n${outreach.body}\n\n--- DM VERSION ---\n${outreach.dm}\n\nOffer: ${outreach.offer}\n`;
}

function photoExtension(dataUrl: string): string {
  const mime = decodeDataUrl(dataUrl)?.mime ?? "image/jpeg";
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  return "jpg";
}

async function airbnbEntries(project: SideHustleProject): Promise<ZipEntry[]> {
  const output = record(project.output);
  const photos = Array.isArray(output.photos) ? (output.photos as PhotoEntry[]) : [];
  const entries: ZipEntry[] = [];

  photos.forEach((photo, index) => {
    const after = decodeDataUrl(photo.after);
    const before = decodeDataUrl(photo.before);
    const number = String(index + 1).padStart(2, "0");
    if (after) {
      entries.push({
        name: `enhanced/listing-${number}.${photoExtension(text(photo.after))}`,
        data: after.buffer,
      });
    }
    if (before) {
      entries.push({
        name: `originals/listing-${number}.${photoExtension(text(photo.before))}`,
        data: before.buffer,
      });
    }
  });

  const summary = record(output.summary);
  entries.push({
    name: "README.txt",
    data: `Listing photo pack
==================

Enhanced photos: ${photos.length}
Average photo score: ${Number(summary.averageScore ?? 0)}/100

What was adjusted: exposure lift, white-balance warmth, midtone contrast, and measured sharpening. The actual room layout, furniture, and architecture were not generated or replaced.

What is included:
- enhanced/ — web-ready JPEGs (1600px long edge, quality 86)
- originals/ — compressed references for the before/after comparison
- outreach.txt — host email and DM, ready to personalize

Before sending, replace any bracketed personal detail and confirm the price with your own offer. No listing performance or occupancy claims are included.
`,
  });
  entries.push({ name: "outreach.txt", data: outreachText(project) });
  entries.push({
    name: "editing-recipe.json",
    data: JSON.stringify(
      photos.map((photo, index) => ({
        photo: index + 1,
        analysis: record(photo).analysis ?? null,
      })),
      null,
      2,
    ),
  });

  return entries;
}

async function adsEntries(project: SideHustleProject): Promise<ZipEntry[]> {
  const output = record(project.output);
  const frames = record(output.frames);
  const entries: ZipEntry[] = [];

  for (const format of ["square", "story"] as AdFormat[]) {
    const frame = frames[format] as AdFrameStored | undefined;
    const svg = text(frame?.svg);
    if (!svg) continue;
    try {
      const png = await renderAdFramePng({
        format,
        width: 1_080,
        height: format === "square" ? 1_080 : 1_920,
        svg,
      });
      entries.push({ name: `${format}/ad-${format}-1080.png`, data: png });
    } catch {
      entries.push({ name: `${format}/ad-${format}.svg`, data: svg });
    }
  }

  entries.push({
    name: "creative.json",
    data: JSON.stringify(output.creative ?? {}, null, 2),
  });
  entries.push({
    name: "caption.txt",
    data: `${text(record(output.creative).caption)}\n`,
  });
  if (text(output.before)) {
    entries.push({ name: "before-weak-ad.txt", data: `${text(output.before)}\n` });
  }
  entries.push({ name: "outreach.txt", data: outreachText(project) });
  entries.push({
    name: "README.txt",
    data: `Local ad package
================

Included: 1080x1080 square PNG, 1080x1920 story PNG, caption, source copy, and the outreach script.

Typography is rendered as vector text, not generated inside the artwork. No reviews, prices, or guarantees were invented. Confirm the offer and any claims with the business before running the ad.
`,
  });

  return entries;
}

async function shortsEntries(project: SideHustleProject): Promise<ZipEntry[]> {
  const output = record(project.output);
  const script = record(output.script);
  const scenes = Array.isArray(output.scenes) ? output.scenes : [];
  const entries: ZipEntry[] = [];

  entries.push({
    name: "script.md",
    data: `# ${text(script.title, project.title)}\n\nHook: ${text(script.hook)}\n\n${scenes
      .map(
        (scene) =>
          `## Scene ${Number(record(scene).index ?? 0)} (${Number(record(scene).start ?? 0)}–${Number(record(scene).end ?? 0)}s)\n\n${text(record(scene).line)}\n\nCaption: ${text(record(scene).caption)}\n\nVisual: ${text(record(scene).visualPrompt)}\n`,
      )
      .join("\n")}\nCTA: ${text(script.cta)}\n`,
  });
  entries.push({
    name: "captions.srt",
    data: text(output.srt),
  });
  entries.push({
    name: "production-sheet.md",
    data: text(output.productionSheet),
  });

  for (const [index, raw] of scenes.entries()) {
    const scene = record(raw);
    const image = text(scene.imageUrl);
    const number = String(index + 1).padStart(2, "0");
    if (image.startsWith("data:")) {
      const decoded = decodeDataUrl(image);
      if (decoded) {
        entries.push({
          name: `scenes/scene-${number}.${decoded.mime.includes("png") ? "png" : "jpg"}`,
          data: decoded.buffer,
        });
      }
    } else if (image.startsWith("http")) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7_000);
        const res = await fetch(image, { signal: controller.signal, cache: "no-store" });
        clearTimeout(timer);
        if (res.ok) {
          const buffer = Buffer.from(await res.arrayBuffer());
          if (buffer.length > 0 && buffer.length < 8_000_000) {
            entries.push({ name: `scenes/scene-${number}.jpg`, data: buffer });
          }
        }
      } catch {
        // A remote stock image is optional; the rest of the pack still ships.
      }
    }
  }

  entries.push({ name: "outreach.txt", data: outreachText(project) });
  entries.push({
    name: "README.txt",
    data: `Faceless Short pack
==================

Included: script.md, six scene visuals, captions.srt, production-sheet.md, and the outreach script.

Scene visuals may come from AI image generation (NVIDIA NIM, Cloudflare FLUX, Hugging Face, Pollinations), Unsplash stock, or clean vector storyboards. Review each frame before publishing and keep the caption safe inside the vertical safe area. No reach, income, or growth claims are included.
`,
  });

  return entries;
}

export interface SideHustlePack {
  filename: string;
  buffer: Buffer;
  contentType: "application/zip";
}

export async function buildSideHustlePack(project: SideHustleProject): Promise<SideHustlePack> {
  const entries =
    project.moduleType === "airbnb"
      ? await airbnbEntries(project)
      : project.moduleType === "ads"
        ? await adsEntries(project)
        : await shortsEntries(project);

  return {
    filename: `kwyre-${project.moduleType}-${slugify(project.title) || project.id.slice(0, 8)}.zip`,
    buffer: buildZip(entries),
    contentType: "application/zip",
  };
}
