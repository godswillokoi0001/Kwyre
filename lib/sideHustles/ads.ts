import sharp from "sharp";
import type { SideHustleOutreach } from "@/lib/types";
import { BANNED_PHRASES } from "@/lib/prompts";
import { truncate } from "@/lib/text";
import { escapeXml } from "./media";

export type AdFormat = "square" | "story";

export interface AdCreativeInput {
  business: string;
  niche: string;
  offer: string;
  weakAd?: string;
}

export interface AdCreative {
  business: string;
  niche: string;
  offer: string;
  weakAd: string;
  headline: string;
  subheadline: string;
  badge: string;
  cta: string;
  caption: string;
  backgroundPrompt: string;
}

export const AD_SYSTEM = `You are a direct-response copywriter for local service businesses.
You write one clear ad, not a brand manifesto. No hype, no invented reviews, no fake numbers, no guarantees, no fake urgency.
Output valid JSON only, no markdown fences.`;

export function buildAdPrompt(input: AdCreativeInput): string {
  return `LOCAL BUSINESS: ${input.business || "(not stated)"}
SERVICE NICHE: ${input.niche}
OFFER: ${input.offer || "(not stated — do not invent a price or discount)"}
EXISTING WEAK AD: ${input.weakAd || "(none supplied)"}

Write a sharper static ad as JSON:
{
  "headline": "3-8 words, concrete, no pun, no question",
  "subheadline": "max 16 words, names the outcome and removes one objection",
  "badge": "max 5 words, the real offer only (or 'Free estimate')",
  "cta": "2-4 words, one action",
  "caption": "40-80 words for the social post. First line stops the scroll. Include the real offer. End with the CTA.",
  "background_prompt": "a photorealistic scene for the ad background, no text, no logos, no people's faces"
}

HARD RULES
- Never invent a price, discount, review count, years in business, license, or guarantee.
- Use the supplied offer exactly; if none is supplied, use "Free estimate" only if that is already implied.
- No clickbait, no ALL CAPS, no emoji, no hashtags.
- No phrases from this list: ${BANNED_PHRASES.join(", ")}.
- No placeholder tokens, brackets, URLs, or phone numbers.
- The background prompt must explicitly say no text, no letters, no logos, no watermark.`;
}

const PLACEHOLDER = /\[[^\]]*\]|\{\{[^}]*\}\}|\bTBD\b|\bexample\.com\b|https?:\/\/\S+|www\.\S+/gi;

function clean(value: unknown, max: number): string {
  let text = typeof value === "string" ? value : "";
  text = text.replace(PLACEHOLDER, " ");
  for (const phrase of BANNED_PHRASES) {
    text = text.replace(new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "");
  }
  return truncate(text.replace(/\s+/g, " ").trim(), max);
}

export function fallbackAdCreative(input: AdCreativeInput): AdCreative {
  const business = clean(input.business, 80) || "Your local team";
  const niche = clean(input.niche, 80) || "local service";
  const offer = clean(input.offer, 60) || "Free estimate";
  return {
    business,
    niche,
    offer,
    weakAd: clean(input.weakAd, 500),
    headline: `${business}, done right the first time`,
    subheadline: `Local ${niche} with a clear quote and a crew that shows up.`,
    badge: offer,
    cta: "Get a quote",
    caption: `${business} handles ${niche} for neighbors who are tired of vague quotes and no-shows. ${offer}. Tell us what you are dealing with and we will give you a straight answer and a clear next step. ${offer === "Free estimate" ? "Ask for a free estimate." : offer}.`,
    backgroundPrompt: `Photorealistic ${niche} work scene, tools and materials, natural daylight, clean composition, no text, no letters, no logos, no watermark, no faces.`,
  };
}

export function normalizeAdCreative(raw: unknown, input: AdCreativeInput): AdCreative {
  const record = (raw ?? {}) as Record<string, unknown>;
  const fallback = fallbackAdCreative(input);
  const headline = clean(record.headline, 90) || fallback.headline;
  const subheadline = clean(record.subheadline, 160) || fallback.subheadline;
  const badge = clean(record.badge, 40) || fallback.badge;
  const cta = clean(record.cta, 32) || fallback.cta;
  const caption = clean(record.caption, 900) || fallback.caption;
  const backgroundPrompt = clean(record.background_prompt, 400) || fallback.backgroundPrompt;

  return {
    business: clean(input.business, 80) || fallback.business,
    niche: clean(input.niche, 80) || fallback.niche,
    offer: clean(input.offer, 60) || fallback.offer,
    weakAd: clean(input.weakAd, 500),
    headline: truncate(headline, 90),
    subheadline: truncate(subheadline, 160),
    badge: truncate(badge, 40),
    cta: truncate(cta, 32),
    caption: truncate(caption, 900),
    backgroundPrompt: truncate(backgroundPrompt, 400),
  };
}

function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.slice(0, maxLines);
}

export interface AdFrame {
  format: AdFormat;
  width: number;
  height: number;
  svg: string;
}

/** Pure SVG layout: typography is real vector text, never baked into AI art. */
export function buildAdSvg(
  creative: AdCreative,
  format: AdFormat,
  backgroundDataUrl?: string | null,
): AdFrame {
  const width = 1_080;
  const height = format === "square" ? 1_080 : 1_920;
  const story = format === "story";

  const headlineSize = story ? 92 : 84;
  const headlineLines = wrap(creative.headline, story ? 22 : 20, 3);
  const headlineBlock = headlineLines
    .map(
      (line, index) =>
        `<text x="76" y="${(story ? 900 : 620) + index * (headlineSize + 8)}" font-family="Helvetica, Arial, sans-serif" font-size="${headlineSize}" font-weight="700" fill="#FFFFFF" letter-spacing="-2">${escapeXml(line)}</text>`,
    )
    .join("");

  const subLines = wrap(creative.subheadline, story ? 38 : 44, 2);
  const subBlock = subLines
    .map(
      (line, index) =>
        `<text x="76" y="${(story ? 1_210 : 850) + index * 42}" font-family="Helvetica, Arial, sans-serif" font-size="32" font-weight="500" fill="#F2EFE9">${escapeXml(line)}</text>`,
    )
    .join("");

  const badgeWidth = Math.min(520, Math.max(190, creative.badge.length * 22 + 52));
  const ctaWidth = Math.min(420, Math.max(210, creative.cta.length * 20 + 64));
  const ctaY = story ? 1_640 : 930;

  const background = backgroundDataUrl
    ? `<image href="${escapeXml(backgroundDataUrl)}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" />`
    : `<defs>
        <linearGradient id="fallback" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0B3A2B" />
          <stop offset="55%" stop-color="#0F6E4F" />
          <stop offset="100%" stop-color="#111214" />
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#fallback)" />
      <circle cx="${width - 160}" cy="${story ? 420 : 250}" r="${story ? 260 : 220}" fill="#E9F2ED" opacity="0.08" />
      <circle cx="120" cy="${height - 220}" r="${story ? 320 : 260}" fill="#E9F2ED" opacity="0.06" />`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(
    `${creative.business} ad: ${creative.headline}`,
  )}">
  ${background}
  <defs>
    <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#111214" stop-opacity="0.08" />
      <stop offset="46%" stop-color="#111214" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#111214" stop-opacity="0.92" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#scrim)" />
  <rect x="76" y="${story ? 116 : 72}" width="${badgeWidth}" height="64" rx="32" fill="#0F6E4F" />
  <text x="${76 + badgeWidth / 2}" y="${(story ? 116 : 72) + 42}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="26" font-weight="700" fill="#FFFFFF">${escapeXml(truncate(creative.badge, 30))}</text>
  <text x="76" y="${story ? 780 : 520}" font-family="Helvetica, Arial, sans-serif" font-size="24" font-weight="700" letter-spacing="4" fill="#D8E7DF">${escapeXml(truncate(creative.business.toUpperCase(), 42))}</text>
  ${headlineBlock}
  ${subBlock}
  <rect x="76" y="${ctaY}" width="${ctaWidth}" height="86" rx="43" fill="#FAF9F7" />
  <text x="${76 + ctaWidth / 2}" y="${ctaY + 55}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="28" font-weight="700" fill="#111214">${escapeXml(truncate(creative.cta, 24))}</text>
  <text x="${76 + ctaWidth + 24}" y="${ctaY + 54}" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="500" fill="#E9F2ED">${escapeXml(truncate(creative.offer, 36))}</text>
</svg>`;

  return { format, width, height, svg };
}

export function adFrameDataUrl(frame: AdFrame): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(frame.svg)}`;
}

export async function renderAdFramePng(frame: AdFrame): Promise<Buffer> {
  return sharp(Buffer.from(frame.svg, "utf8")).png({ compressionLevel: 9 }).toBuffer();
}

export function buildAdOutreach(creative: AdCreative, offer = "$200/mo"): SideHustleOutreach {
  return {
    subject: `I remade one ${creative.niche} ad for ${creative.business}`,
    body: [
      `Hi — I came across ${creative.business} while looking at ${creative.niche} ads in your area.`,
      "",
      `I rewrote one ad using your actual offer. The remake is attached: a square version and a story version, with the headline, offer badge, and caption ready to post. Nothing about your business was invented.`,
      "",
      `If it fits, I can keep a small rotation coming each month for ${offer} — 8 finished static ads with captions, built from your real offers and jobs. You approve every one before it runs.`,
      "",
      "Want to see the full-size files, or should I remake a second ad for a different service?",
    ].join("\n"),
    dm: `Hey — I remade one ${creative.niche} ad for ${creative.business} using your real offer. Want me to send the square + story files? I do a monthly rotation for ${offer} if it's useful.`,
    offer,
  };
}

export function buildAdTitle(creative: AdCreativeInput): string {
  return truncate(`${creative.business || creative.niche || "Local"} ad remake`, 90);
}
