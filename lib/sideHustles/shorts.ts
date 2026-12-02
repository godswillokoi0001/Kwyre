import type { SideHustleOutreach } from "@/lib/types";
import { BANNED_PHRASES } from "@/lib/prompts";
import { truncate } from "@/lib/text";
import { escapeXml, srtTime } from "./media";

export interface ShortsInput {
  topic: string;
  audience: string;
  angle?: string;
}

export interface ShortScene {
  index: number;
  start: number;
  end: number;
  line: string;
  caption: string;
  visualPrompt: string;
  imageUrl?: string | null;
  imageSource?: "nvidia" | "flux" | "huggingface" | "pollinations" | "unsplash" | "storyboard" | null;
}

export interface ShortsScript {
  title: string;
  topic: string;
  audience: string;
  hook: string;
  scenes: ShortScene[];
  cta: string;
  totalSeconds: number;
}

export const SHORTS_SYSTEM = `You write retention-first vertical video scripts for faceless YouTube Shorts.
Every line is spoken narration. Every caption is short enough to read in under two seconds.
No invented statistics, no fake studies, no promises of income, no "in this video" filler.
Output valid JSON only, no markdown fences.`;

export function buildShortsPrompt(input: ShortsInput, signals: string[] = []): string {
  return `TOPIC: ${input.topic}
AUDIENCE: ${input.audience || "(general)"}
ANGLE: ${input.angle || "(choose the sharpest practical angle)"}
${signals.length ? `PUBLIC SEARCH SIGNALS (context only, not performance data):\n${signals.map((signal) => `- ${signal}`).join("\n")}\n` : ""}
Write a 30-45 second faceless Short as JSON:
{
  "title": "short working title",
  "hook": "first spoken line, under 12 words, creates an open loop without clickbait",
  "scenes": [
    {
      "line": "spoken narration, 12-24 words",
      "caption": "on-screen caption, max 7 words",
      "visual_prompt": "a concrete photorealistic b-roll scene, no text, no logos, no faces"
    }
  ],
  "cta": "one short closing line"
}

RULES
- Exactly 6 scenes. Each scene is 5-8 seconds when read at a natural pace.
- Scene 1 pays off the hook immediately; no throat-clearing.
- Each scene advances one concrete point. No repeated ideas.
- The final scene is the CTA and must not promise results.
- Captions are not duplicates of the full narration; they are the 3-7 word emphasis.
- No phrases from this list: ${BANNED_PHRASES.join(", ")}.
- No placeholder tokens, brackets, URLs, or invented numbers.
- Visual prompts must say no text, no letters, no logos, no watermark, no recognizable faces.`;
}

function sanitizeLine(value: unknown, max: number): string {
  let text = typeof value === "string" ? value : "";
  text = text.replace(/\[[^\]]*\]|\{\{[^}]*\}\}|\bTBD\b|https?:\/\/\S+/gi, " ");
  for (const phrase of BANNED_PHRASES) {
    text = text.replace(new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "");
  }
  return truncate(text.replace(/\s+/g, " ").trim(), max);
}

function withTiming(
  scenes: Omit<ShortScene, "index" | "start" | "end">[],
  duration = 7,
): ShortScene[] {
  return scenes.map((scene, index) => ({
    ...scene,
    index: index + 1,
    start: Number((index * duration).toFixed(2)),
    end: Number(((index + 1) * duration).toFixed(2)),
  }));
}

export function fallbackShortsScript(input: ShortsInput): ShortsScript {
  const topic = sanitizeLine(input.topic, 90) || "a skill worth learning";
  const audience = sanitizeLine(input.audience, 90) || "beginners";
  const scenes = withTiming([
    {
      line: `Most ${audience} think ${topic} is about talent. It is mostly about one repeatable loop.`,
      caption: "It is a loop, not talent",
      visualPrompt: `Photorealistic desk with notes and a laptop, morning light, no text, no logos, no faces`,
    },
    {
      line: "First, pick one narrow outcome you can finish this week, not a giant goal.",
      caption: "One narrow outcome",
      visualPrompt: `Photorealistic close-up of a hand writing three short lines in a notebook, no text readable, no logos`,
    },
    {
      line: "Second, do the smallest complete version today, even if it is rough.",
      caption: "Ship the rough version",
      visualPrompt: `Photorealistic workbench with simple tools and a half-finished project, natural light, no faces`,
    },
    {
      line: "Third, write down what broke. That note is the next session's starting point.",
      caption: "Log what broke",
      visualPrompt: `Photorealistic notebook with a pen and coffee on a worn wooden table, shallow depth of field, no readable text`,
    },
    {
      line: "Repeat that loop four times and you have a process you can actually keep.",
      caption: "Four loops beats a plan",
      visualPrompt: `Photorealistic calendar and pencil on a clean desk, soft daylight, no text, no logos`,
    },
    {
      line: `If you want the one-page ${topic} checklist, it is in the description.`,
      caption: "Checklist in description",
      visualPrompt: `Photorealistic single sheet of paper on a neutral surface, no readable text, no logos`,
    },
  ]);

  return {
    title: truncate(`The ${topic} loop`, 90),
    topic,
    audience,
    hook: scenes[0].line,
    scenes,
    cta: scenes[scenes.length - 1].line,
    totalSeconds: scenes[scenes.length - 1].end,
  };
}

export function normalizeShortsScript(raw: unknown, input: ShortsInput): ShortsScript {
  const record = (raw ?? {}) as Record<string, unknown>;
  const fallback = fallbackShortsScript(input);
  const rawScenes = Array.isArray(record.scenes) ? record.scenes : [];

  const cleaned = rawScenes
    .map((item) => {
      const scene = (item ?? {}) as Record<string, unknown>;
      return {
        line: sanitizeLine(scene.line ?? scene.narration, 240),
        caption: sanitizeLine(scene.caption ?? scene.on_screen_caption, 64),
        visualPrompt: sanitizeLine(scene.visual_prompt ?? scene.visualPrompt, 320),
      };
    })
    .filter((scene) => scene.line.length > 0)
    .slice(0, 6);

  if (cleaned.length < 3) return fallback;

  const complete = cleaned.map((scene, index) => ({
    ...scene,
    caption: scene.caption || truncate(scene.line, 48),
    visualPrompt:
      scene.visualPrompt ||
      fallback.scenes[index % fallback.scenes.length]?.visualPrompt ||
      "Photorealistic b-roll, natural light, no text, no logos, no faces",
  }));

  const scenes = withTiming(complete, cleaned.length >= 6 ? 7 : 8);
  const hook = sanitizeLine(record.hook, 140) || scenes[0].line;

  return {
    title: sanitizeLine(record.title, 90) || fallback.title,
    topic: input.topic,
    audience: input.audience,
    hook,
    scenes,
    cta: sanitizeLine(record.cta, 140) || scenes[scenes.length - 1].line,
    totalSeconds: scenes[scenes.length - 1].end,
  };
}

/** Standard SRT with sequential cue numbers and millisecond timestamps. */
export function buildSrt(script: ShortsScript): string {
  return `${script.scenes
    .map(
      (scene, index) =>
        `${index + 1}\n${srtTime(scene.start)} --> ${srtTime(scene.end)}\n${scene.caption}\n`,
    )
    .join("\n")}\n`;
}

export function buildProductionSheet(script: ShortsScript): string {
  const rows = script.scenes
    .map(
      (scene) =>
        `| ${scene.index} | ${srtTime(scene.start).slice(3, 8)}–${srtTime(scene.end).slice(3, 8)} | ${scene.line.replace(/\|/g, "/")} | ${scene.caption.replace(/\|/g, "/")} | ${scene.visualPrompt.replace(/\|/g, "/")} |`,
    )
    .join("\n");

  return `# ${script.title}

**Topic:** ${script.topic}
**Audience:** ${script.audience}
**Runtime:** ${script.totalSeconds}s · 9:16 vertical
**Hook:** ${script.hook}

| # | Time | Narration | Caption | Visual prompt |
|---|------|-----------|---------|---------------|
${rows}

**CTA:** ${script.cta}

Production notes: record narration calm and slightly faster than conversation. Cut on the caption beat, not mid-sentence. Keep captions inside the safe area (top 12%, bottom 18%).
`;
}

export function buildStoryboardSvg(scene: ShortScene, title: string): string {
  const palettes = [
    ["#0F6E4F", "#0A2B20"],
    ["#7A4A20", "#20130A"],
    ["#1E3A5F", "#0B1522"],
    ["#5B2A4E", "#1D0D19"],
    ["#3F4B20", "#151A0B"],
    ["#2B2F36", "#0E1013"],
  ];
  const [accent, deep] = palettes[(scene.index - 1) % palettes.length];
  const captionLines = scene.caption.split(/\s+/).reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1];
    if (last && `${last} ${word}`.length <= 16) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
    return lines;
  }, []);

  const caption = captionLines
    .slice(0, 3)
    .map(
      (line, index) =>
        `<text x="540" y="${900 + index * 110}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="88" font-weight="700" fill="#FAF9F7">${escapeXml(line)}</text>`,
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920" role="img" aria-label="${escapeXml(`Scene ${scene.index}: ${scene.caption}`)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${deep}" />
      <stop offset="100%" stop-color="${accent}" />
    </linearGradient>
  </defs>
  <rect width="1080" height="1920" fill="url(#bg)" />
  <circle cx="860" cy="420" r="280" fill="#FAF9F7" opacity="0.06" />
  <circle cx="180" cy="1500" r="340" fill="#FAF9F7" opacity="0.05" />
  <rect x="76" y="140" width="120" height="6" fill="#FAF9F7" opacity="0.6" />
  <text x="76" y="220" font-family="Helvetica, Arial, sans-serif" font-size="30" font-weight="700" letter-spacing="5" fill="#FAF9F7" opacity="0.72">SCENE ${scene.index} / ${escapeXml(truncate(title, 28))}</text>
  ${caption}
  <text x="540" y="1700" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="26" fill="#FAF9F7" opacity="0.55">9:16 · ${scene.start.toFixed(0)}–${scene.end.toFixed(0)}s</text>
</svg>`;
}

export interface UnsplashPhoto {
  url: string;
  alt: string;
  photographer: string;
}

export function normalizeUnsplashPhoto(payload: unknown): UnsplashPhoto | null {
  const record = (payload ?? {}) as Record<string, unknown>;
  const results = Array.isArray(record.results) ? record.results : [];
  for (const item of results) {
    const photo = (item ?? {}) as Record<string, unknown>;
    const urls = (photo.urls ?? {}) as Record<string, unknown>;
    const url = [urls.regular, urls.full, urls.small].find(
      (value): value is string => typeof value === "string" && value.startsWith("http"),
    );
    if (!url) continue;
    const user = (photo.user ?? {}) as Record<string, unknown>;
    return {
      url,
      alt:
        typeof photo.alt_description === "string"
          ? photo.alt_description
          : typeof photo.description === "string"
            ? photo.description
            : "",
      photographer: typeof user.name === "string" ? user.name : "",
    };
  }
  return null;
}

export async function searchUnsplash(input: {
  apiKey: string;
  query: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<UnsplashPhoto | null> {
  const key = (input.apiKey ?? "").trim();
  if (!key) return null;
  const fetchImpl = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 7_000);
  try {
    const res = await fetchImpl(
      `https://api.unsplash.com/search/photos?query=${encodeURIComponent(
        input.query,
      )}&orientation=portrait&per_page=1`,
      {
        headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" },
        signal: controller.signal,
        cache: "no-store",
      },
    );
    if (!res.ok) return null;
    return normalizeUnsplashPhoto(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function buildShortsOutreach(script: ShortsScript, offer = "$150/mo"): SideHustleOutreach {
  return {
    subject: `Short-form cut of your ${truncate(script.topic, 40)} video`,
    body: [
      `Hi — I watch a lot of ${truncate(script.topic, 60)} content and your long-form videos carry more than one Short.`,
      "",
      `I turned one idea into a complete 9:16 package: a 35-second retention script, six scene visuals, burned-in caption copy, and an .srt file. It is attached as a pack, with no claims about your channel and no invented numbers.`,
      "",
      `If it is useful, I can repurpose one long video a week into four Shorts for ${offer} — script, visuals, captions, and the upload sheet. You keep final approval on every cut.`,
      "",
      "Want to see the vertical preview, or should I cut a second angle from the same video?",
    ].join("\n"),
    dm: `Hey — I turned one of your ${truncate(script.topic, 40)} ideas into a 9:16 Short pack (script, 6 visuals, .srt). Want me to send the preview? I do 4 cuts a week for ${offer}.`,
    offer,
  };
}

export function buildShortsTitle(topic: string): string {
  return truncate(`${topic || "Faceless"} Short pack`, 90);
}
