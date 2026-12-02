import sharp from "sharp";
import type { SideHustleOutreach } from "@/lib/types";
import { truncate } from "@/lib/text";
import { bufferToDataUrl, decodeDataUrl } from "./media";

export interface PhotoAnalysis {
  width: number;
  height: number;
  aspect: string;
  brightness: number;
  contrast: number;
  warmth: number;
  sharpness: number;
  score: number;
  issues: string[];
  fixes: string[];
}

export interface EnhanceRecipe {
  brightness: number;
  saturation: number;
  contrast: number;
  lift: number;
  warmth: number;
  sharpen: number;
}

export interface EnhancedPhoto {
  beforeDataUrl: string;
  afterDataUrl: string;
  analysis: PhotoAnalysis;
  recipe: EnhanceRecipe;
  source: "local" | "cloudflare";
  note: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value);
}

async function luminance(buffer: Buffer): Promise<{ mean: number; stdev: number; variance: number }> {
  const { data, info } = await sharp(buffer, { failOn: "none" })
    .rotate()
    .resize(320, 320, { fit: "inside", withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  if (width < 3 || height < 3) return { mean: 128, stdev: 32, variance: 1024 };

  let sum = 0;
  for (const value of data) sum += value;
  const mean = sum / data.length;
  let varianceSum = 0;
  for (const value of data) varianceSum += (value - mean) ** 2;
  const variance = varianceSum / data.length;

  // Laplacian variance is a dependable blur signal on a normalized thumbnail.
  let laplacianSum = 0;
  let laplacianSq = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const lap =
        4 * data[index] - data[index - 1] - data[index + 1] - data[index - width] - data[index + width];
      laplacianSum += lap;
      laplacianSq += lap * lap;
      count += 1;
    }
  }
  const lapMean = count > 0 ? laplacianSum / count : 0;
  const lapVariance = count > 0 ? laplacianSq / count - lapMean ** 2 : 0;
  return { mean, stdev: Math.sqrt(variance), variance: Math.max(0, lapVariance) };
}

/** Real pixel statistics only: brightness, contrast, warmth, and blur. */
export async function analyzePhotoBuffer(buffer: Buffer): Promise<PhotoAnalysis> {
  const image = sharp(buffer, { failOn: "none" }).rotate();
  const [meta, stats, luma] = await Promise.all([image.metadata(), image.stats(), luminance(buffer)]);
  const red = stats.channels[0]?.mean ?? 128;
  const blue = stats.channels[2]?.mean ?? 128;

  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  const ratio = width && height ? width / height : 1;
  const aspect =
    Math.abs(ratio - 1) < 0.05
      ? "square"
      : Math.abs(ratio - 3 / 2) < 0.08
        ? "3:2"
        : ratio > 1
          ? "landscape"
          : "portrait";

  const brightness = round(clamp((luma.mean / 255) * 100, 0, 100));
  const contrast = round(clamp((luma.stdev / 80) * 100, 0, 100));
  const warmth = round(clamp(50 + (red - blue) / 2.55, 0, 100));
  const sharpness = round(clamp(Math.sqrt(luma.variance) * 2.6, 0, 100));

  const issues: string[] = [];
  const fixes: string[] = [];
  let score = 100;

  if (brightness < 44) {
    score -= 24;
    issues.push("Underexposed — the room reads dark and small.");
    fixes.push("Lift exposure about 20% and open the shadows.");
  } else if (brightness < 54) {
    score -= 12;
    issues.push("Slightly dark for a listing thumbnail.");
    fixes.push("Add a gentle exposure lift so the first photo reads at a glance.");
  } else if (brightness > 88) {
    score -= 18;
    issues.push("Highlights are close to clipping.");
    fixes.push("Recover the window light and pull highlights down.");
  }

  if (contrast < 24) {
    score -= 18;
    issues.push("Flat contrast — surfaces blend together.");
    fixes.push("Add midtone contrast and a little clarity.");
  } else if (contrast < 32) {
    score -= 8;
    issues.push("Soft contrast.");
    fixes.push("Tune contrast so furniture separates from the walls.");
  }

  if (sharpness < 20) {
    score -= 22;
    issues.push("Soft focus or camera shake.");
    fixes.push("Reshoot with the phone braced, or add measured sharpening.");
  } else if (sharpness < 32) {
    score -= 10;
    issues.push("Detail is a little soft on the edges.");
    fixes.push("Apply light capture sharpening.");
  }

  if (warmth < 38) {
    score -= 10;
    issues.push("Cool blue cast makes the room feel clinical.");
    fixes.push("Warm the white balance toward neutral daylight.");
  } else if (warmth > 68) {
    score -= 10;
    issues.push("Heavy orange cast from indoor bulbs.");
    fixes.push("Cool the white balance slightly for clean whites.");
  }

  if (aspect === "portrait") {
    score -= 6;
    issues.push("Portrait crop letterboxes in most listing grids.");
    fixes.push("Shoot landscape 3:2 for the cover and keep verticals for the gallery.");
  }

  if (issues.length === 0) {
    fixes.push("Already strong: keep the same light and framing for the rest of the set.");
  }

  return {
    width,
    height,
    aspect,
    brightness,
    contrast,
    warmth,
    sharpness,
    score: round(clamp(score, 10, 100)),
    issues,
    fixes,
  };
}

export function recipeFor(analysis: PhotoAnalysis): EnhanceRecipe {
  const brightness = clamp(1 + (58 - analysis.brightness) / 500, 0.98, 1.12);
  const saturation = analysis.warmth < 44 ? 1.12 : 1.05;
  const contrast = clamp(1 + Math.max(0, 44 - analysis.contrast) / 300, 1, 1.1);
  // Direct exposure lift. Gamma/contrast alone crushes near-black interiors.
  const lift = clamp(((58 - analysis.brightness) / 100) * 255, -40, 120);
  const warmth = clamp((50 - analysis.warmth) / 100, -0.06, 0.06);
  const sharpen = analysis.sharpness < 30 ? 1.1 : 0.7;
  return {
    brightness: Math.round(brightness * 100) / 100,
    saturation: Math.round(saturation * 100) / 100,
    contrast: Math.round(contrast * 100) / 100,
    lift: Math.round(lift),
    warmth: Math.round(warmth * 1000) / 1000,
    sharpen: Math.round(sharpen * 100) / 100,
  };
}

function renderEnhanced(buffer: Buffer, recipe: EnhanceRecipe): Promise<Buffer> {
  const warmth = recipe.warmth;
  return sharp(buffer, { failOn: "none" })
    .rotate()
    .resize({ width: 1_600, height: 1_600, fit: "inside", withoutEnlargement: true })
    .linear(recipe.contrast, -(128 * recipe.contrast) + 128 + recipe.lift)
    .modulate({ brightness: recipe.brightness, saturation: recipe.saturation })
    .recomb([
      [1 + warmth, 0, 0],
      [0, 1, 0],
      [0, 0, 1 - warmth],
    ])
    .sharpen({ sigma: recipe.sharpen, m1: 0.9, m2: 0.5 })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
}

export interface EnhanceOptions {
  cloudflare?: { accountId: string; apiToken: string } | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function tryCloudflare(
  buffer: Buffer,
  options: EnhanceOptions,
): Promise<{ buffer: Buffer } | null> {
  if (!options.cloudflare?.accountId || !options.cloudflare.apiToken) return null;
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8_000);
  try {
    const res = await fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        options.cloudflare.accountId,
      )}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.cloudflare.apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt:
            "Professional real-estate listing photo. Brighten natural daylight, neutralize white balance, recover shadows, keep the exact room layout, furniture, and architecture unchanged. No new objects, no people, no text, no watermark.",
          image: buffer.toString("base64"),
          steps: 4,
        }),
        signal: controller.signal,
        cache: "no-store",
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: { image?: string } };
    const base64 = data.result?.image;
    if (!base64) return null;
    const enhanced = Buffer.from(base64, "base64");
    return enhanced.length > 0 ? { buffer: enhanced } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Always returns a usable before/after pair. Cloudflare is attempted only when
 * explicitly requested; the sharp pipeline keeps the actual room structure and
 * never depends on credits.
 */
export async function enhanceListingPhoto(
  before: Buffer,
  options: EnhanceOptions & { useCloudflare?: boolean } = {},
): Promise<EnhancedPhoto> {
  const analysis = await analyzePhotoBuffer(before);
  const recipe = recipeFor(analysis);

  const [beforeSmall, localAfter] = await Promise.all([
    sharp(before, { failOn: "none" })
      .rotate()
      .resize({ width: 1_000, height: 1_000, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 72, mozjpeg: true })
      .toBuffer(),
    renderEnhanced(before, recipe),
  ]);

  let after = localAfter;
  let source: "local" | "cloudflare" = "local";
  let note = "Enhanced with the built-in $0 pipeline (structure preserved).";
  if (options.useCloudflare) {
    const remote = await tryCloudflare(before, options);
    if (remote) {
      after = await sharp(remote.buffer, { failOn: "none" })
        .rotate()
        .resize({ width: 1_600, height: 1_600, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 86, mozjpeg: true })
        .toBuffer();
      source = "cloudflare";
      note = "Enhanced with Cloudflare Workers AI, then normalized for download.";
    } else {
      note = "Cloudflare was unavailable, so the built-in $0 pipeline was used instead.";
    }
  }

  return {
    beforeDataUrl: bufferToDataUrl(beforeSmall),
    afterDataUrl: bufferToDataUrl(after),
    analysis,
    recipe,
    source,
    note,
  };
}

export function buildAirbnbOutreach(input: {
  location: string;
  photoCount: number;
  issues: string[];
  offer?: string;
}): SideHustleOutreach {
  const location = truncate(input.location || "your area", 80);
  const issue = input.issues[0] ?? "the lighting reads darker than the room actually is";
  const offer = input.offer ?? "$49";
  const count = Math.max(1, input.photoCount);

  return {
    subject: `I fixed one of your ${location} listing photos — free`,
    body: [
      `Hi — I was looking at ${location} stays and opened your listing. The photos have a good room to work with, but ${issue.toLowerCase()}`,
      "",
      `I retouched one photo for free so you can see the difference side by side. No charge, no signup.`,
      "",
      `If you like it, the full set is ${offer}: ${count} photo${count === 1 ? "" : "s"} brightened, warmed, and export-ready for Airbnb, your website, and social. I keep the actual room layout untouched — no fake furniture, no invented views.`,
      "",
      "Want the full pack? Reply with the listing link and I'll send it over.",
    ].join("\n"),
    dm: `Hey — I retouched one photo from your ${location} listing for free. The room is great, but ${issue.toLowerCase()} Want me to send the before/after? Full ${count}-photo pack is ${offer} if it's useful.`,
    offer,
  };
}

export function buildAirbnbTitle(location: string): string {
  return truncate(location ? `${location} listing photo pack` : "Airbnb listing photo pack", 90);
}

/** Validates and decodes one uploaded photo; null means "skip this file". */
export function decodePhoto(value: unknown): Buffer | null {
  const decoded = decodeDataUrl(value);
  if (!decoded) return null;
  if (!/^image\/(jpeg|png|webp|avif)$/.test(decoded.mime)) return null;
  if (decoded.buffer.length < 512 || decoded.buffer.length > 8_000_000) return null;
  return decoded.buffer;
}
