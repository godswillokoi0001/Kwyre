"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type {
  EbookChapter,
  EbookProject,
  VisualAssetSource,
  VisualStyleId,
} from "@/lib/types";
import type { ImageProviderId, PixabayImageType } from "@/lib/media/imagePool";
import { extractVisualBlocks, type VisualBlock } from "@/lib/pdf/visualBlocks";
import {
  VISUAL_BLOCK_TYPES,
  visualBlockLabel,
  type VisualBlockType,
} from "@/lib/visuals/chartBuilder";
import {
  DEFAULT_VISUAL_STYLE,
  VISUAL_STYLES,
  isVisualStyleId,
  visualStyleMeta,
} from "@/lib/visuals/styles";
import { cn } from "@/lib/cn";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";
import { apiJson } from "./shared";

type SlotTarget = { target: "cover" } | { target: "chapter"; chapterIndex: number };
type SlotSource = VisualAssetSource;
type ProviderChoice = ImageProviderId | "auto";

interface ProviderStatus {
  id: string;
  label: string;
  configured: boolean;
  keyless: boolean;
}

interface SlotPayload {
  target: "cover" | "chapter";
  chapterIndex: number | null;
  imageUrl: string;
  caption: string;
  source: SlotSource;
  model: string;
  badge: string;
  style: VisualStyleId;
  note: string | null;
}

interface SlotResponse {
  slot: SlotPayload;
  project: EbookProject;
  chapters: EbookChapter[];
  chapter: EbookChapter | null;
}

interface StockPhoto {
  id: string;
  thumbUrl: string;
  imageUrl: string;
  photographer: string | null;
  alt: string;
  imageType?: string;
}

interface StockSearchResponse {
  photos: StockPhoto[];
  query: string;
  imageType?: PixabayImageType;
  note?: string | null;
}

interface BlockResponse {
  chapter: EbookChapter;
  blocks: VisualBlock[];
  note: string | null;
}

interface Pill {
  tone: "ok" | "error";
  text: string;
}

const BADGE =
  "inline-flex items-center rounded-full border border-[#BFDCCF] bg-accentSoft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-accent";
const PILL_OK = "border-[#BFDCCF] bg-accentSoft text-accent";
const PILL_ERROR = "border-[#E6C9C4] bg-[#FBF0EE] text-[#8C3A2B]";

const PROVIDER_OPTIONS: { id: ProviderChoice; label: string }[] = [
  { id: "auto", label: "Auto Cascade (FLUX → Pixabay → Unsplash → Pollinations)" },
  { id: "cloudflare", label: "Cloudflare FLUX" },
  { id: "pixabay", label: "Pixabay (Photos / Illustrations / Vectors)" },
  { id: "unsplash", label: "Unsplash (Editorial Photos)" },
  { id: "pollinations", label: "Pollinations (AI Fallback)" },
];

const PIXABAY_TYPES: { id: PixabayImageType; label: string }[] = [
  { id: "all", label: "All Types" },
  { id: "photo", label: "Photos" },
  { id: "illustration", label: "Illustrations" },
  { id: "vector", label: "Vectors" },
];

function slotKey(target: SlotTarget): string {
  return target.target === "cover" ? "cover" : `chapter-${target.chapterIndex}`;
}

function badgeFor(source: SlotSource, style: VisualStyleId): string {
  if (source === "flux") return visualStyleMeta(style).badge;
  if (source === "pixabay") return "Pixabay";
  if (source === "unsplash") return "Unsplash";
  if (source === "pollinations") return "Pollinations";
  if (source === "upload") return "Uploaded";
  return "Typographic Only";
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("That file could not be read."));
    };
    reader.onerror = () => reject(new Error("That file could not be read."));
    reader.readAsDataURL(file);
  });
}

export function VisualsStudio({
  project,
  chapters,
  onProject,
  onChapters,
  onRefreshPreview,
  onError,
  onNotice,
}: {
  project: EbookProject;
  chapters: EbookChapter[];
  onProject: Dispatch<SetStateAction<EbookProject>>;
  onChapters: Dispatch<SetStateAction<EbookChapter[]>>;
  onRefreshPreview: () => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
}) {
  const ordered = useMemo(
    () => [...chapters].sort((a, b) => a.chapterIndex - b.chapterIndex),
    [chapters],
  );
  const busyKeyRef = useRef<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [savingStyle, setSavingStyle] = useState(false);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [status, setStatus] = useState<Record<string, Pill>>({});
  const [styleDrafts, setStyleDrafts] = useState<Record<string, VisualStyleId>>({});
  const [providerDrafts, setProviderDrafts] = useState<Record<string, ProviderChoice>>({});
  const [promptDrafts, setPromptDrafts] = useState<Record<string, string>>({});
  const [queryDrafts, setQueryDrafts] = useState<Record<string, string>>({});
  const [pixabayTypeDrafts, setPixabayTypeDrafts] = useState<Record<string, PixabayImageType>>({});
  const [stockPicker, setStockPicker] = useState<{
    key: string;
    source: "pixabay" | "unsplash";
    query: string;
    imageType?: PixabayImageType;
    photos: StockPhoto[];
  } | null>(null);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [run, setRun] = useState<{ total: number; done: number } | null>(null);
  const stopRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const [chartBusy, setChartBusy] = useState<number | null>(null);
  const [chartType, setChartType] = useState<Record<number, VisualBlockType>>({});
  const [chartStatus, setChartStatus] = useState<Record<number, Pill>>({});
  const [editingChart, setEditingChart] = useState<number | null>(null);
  const [chartDraft, setChartDraft] = useState<Record<number, string>>({});

  const activeDefault = project.visualStyle ?? DEFAULT_VISUAL_STYLE;

  useEffect(() => {
    let cancelled = false;
    apiJson<{ providers: ProviderStatus[] }>(`/api/ebooks/${project.id}/visuals/slot`)
      .then((data) => {
        if (!cancelled && Array.isArray(data.providers)) setProviders(data.providers);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [project.id]);

  function setStatusFor(key: string, next: Pill | null) {
    setStatus((current) => {
      const copy = { ...current };
      if (next) copy[key] = next;
      else delete copy[key];
      return copy;
    });
  }

  function setChartStatusFor(index: number, next: Pill | null) {
    setChartStatus((current) => {
      const copy = { ...current };
      if (next) copy[index] = next;
      else delete copy[index];
      return copy;
    });
  }

  function applySlot(data: SlotResponse) {
    onProject((previous) => ({
      ...previous,
      coverImageUrl: data.project.coverImageUrl,
      coverImageSource: data.project.coverImageSource,
      visualStyle: data.project.visualStyle ?? previous.visualStyle,
      status: data.project.status,
    }));
    onChapters((previous) =>
      previous.map((chapter) => {
        const next = data.chapters.find(
          (item) => item.chapterIndex === chapter.chapterIndex,
        );
        return next ? { ...chapter, ...next } : chapter;
      }),
    );
    onRefreshPreview();
  }

  function targetFields(target: SlotTarget): { target: string; chapterIndex?: number } {
    return target.target === "chapter"
      ? { target: "chapter", chapterIndex: target.chapterIndex }
      : { target: "cover" };
  }

  async function postSlot(
    target: SlotTarget,
    payload: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<SlotResponse> {
    return apiJson<SlotResponse>(`/api/ebooks/${project.id}/visuals/slot`, {
      method: "POST",
      signal,
      body: JSON.stringify({ ...targetFields(target), ...payload }),
    });
  }

  async function chooseDefaultStyle(style: VisualStyleId) {
    if (!isVisualStyleId(style) || style === activeDefault) return;
    setSavingStyle(true);
    onError(null);
    try {
      const data = await apiJson<{ project: EbookProject }>(`/api/ebooks/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ visualStyle: style }),
      });
      onProject((previous) => ({
        ...previous,
        visualStyle: data.project.visualStyle ?? style,
      }));
      onNotice(`${visualStyleMeta(style).label} is now the default for new visual slots.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setSavingStyle(false);
    }
  }

  async function regenerate(
    target: SlotTarget,
    options: { signal?: AbortSignal } = {},
  ): Promise<boolean> {
    const key = slotKey(target);
    const chapter =
      target.target === "chapter"
        ? ordered.find((item) => item.chapterIndex === target.chapterIndex) ?? null
        : null;
    const style = styleDrafts[key] ?? chapter?.featureImageStyle ?? activeDefault;
    const customPrompt = (promptDrafts[key] ?? "").trim();
    const providerOverride = providerDrafts[key] ?? "auto";

    busyKeyRef.current = key;
    setBusyKey(key);
    setStatusFor(key, null);
    try {
      const data = await postSlot(
        target,
        {
          action: "regenerate",
          style,
          providerOverride,
          ...(customPrompt ? { customPrompt } : {}),
        },
        options.signal,
      );
      applySlot(data);
      setStatusFor(key, {
        tone: data.slot.source === "typographic" ? "error" : "ok",
        text:
          data.slot.source === "typographic"
            ? data.slot.note || "No image provider responded, so this slot uses a typographic opener."
            : `${data.slot.badge} (${data.slot.model}) saved to this slot only.`,
      });
      return true;
    } catch (error) {
      if (!options.signal?.aborted) {
        setStatusFor(key, {
          tone: "error",
          text: error instanceof Error ? error.message : String(error),
        });
      }
      return false;
    } finally {
      busyKeyRef.current = null;
      setBusyKey((current) => (current === key ? null : current));
    }
  }

  async function browsePixabay(target: SlotTarget, overrideType?: PixabayImageType) {
    const key = slotKey(target);
    setBusyKey(key);
    setStatusFor(key, null);
    try {
      const query = (queryDrafts[key] ?? "").trim();
      const imageType = overrideType ?? pixabayTypeDrafts[key] ?? "all";
      const data = await apiJson<StockSearchResponse>(
        `/api/ebooks/${project.id}/visuals/slot`,
        {
          method: "POST",
          body: JSON.stringify({
            ...targetFields(target),
            action: "search_pixabay",
            pixabayImageType: imageType,
            ...(query ? { pixabayQuery: query } : {}),
          }),
        },
      );
      setStockPicker({
        key,
        source: "pixabay",
        query: data.query,
        imageType: data.imageType ?? imageType,
        photos: data.photos,
      });
      if (data.photos.length === 0) {
        setStatusFor(key, {
          tone: "error",
          text: data.note || "Pixabay returned no matches. Try a broader query.",
        });
      }
    } catch (error) {
      setStockPicker(null);
      setStatusFor(key, {
        tone: "error",
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function browseUnsplash(target: SlotTarget) {
    const key = slotKey(target);
    setBusyKey(key);
    setStatusFor(key, null);
    try {
      const query = (queryDrafts[key] ?? "").trim();
      const data = await apiJson<StockSearchResponse>(
        `/api/ebooks/${project.id}/visuals/slot`,
        {
          method: "POST",
          body: JSON.stringify({
            ...targetFields(target),
            action: "search_unsplash",
            ...(query ? { unsplashQuery: query } : {}),
          }),
        },
      );
      setStockPicker({ key, source: "unsplash", query: data.query, photos: data.photos });
      if (data.photos.length === 0) {
        setStatusFor(key, {
          tone: "error",
          text: data.note || "Unsplash returned no photos. Try a broader search.",
        });
      }
    } catch (error) {
      setStockPicker(null);
      setStatusFor(key, {
        tone: "error",
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function pickStock(target: SlotTarget, source: "pixabay" | "unsplash", photo: StockPhoto) {
    const key = slotKey(target);
    setBusyKey(key);
    setStatusFor(key, null);
    try {
      const data = await postSlot(
        target,
        source === "pixabay"
          ? { action: "pick_pixabay", pixabayPhotoUrl: photo.imageUrl }
          : { action: "pick_unsplash", unsplashPhotoUrl: photo.imageUrl },
      );
      applySlot(data);
      setStockPicker(null);
      const label = source === "pixabay" ? "Pixabay" : "Unsplash";
      setStatusFor(key, {
        tone: "ok",
        text: photo.photographer
          ? `${label} image by ${photo.photographer}, embedded as base64 for print.`
          : `${label} image embedded as base64 for print.`,
      });
    } catch (error) {
      setStatusFor(key, {
        tone: "error",
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function upload(target: SlotTarget, file: File) {
    const key = slotKey(target);
    if (file.size > 9 * 1024 * 1024) {
      setStatusFor(key, {
        tone: "error",
        text: "That image is larger than 9 MB. Resize it and try again.",
      });
      return;
    }
    setBusyKey(key);
    setStatusFor(key, null);
    try {
      const dataUrl = await fileToDataUrl(file);
      const data = await postSlot(target, {
        action: "upload",
        imageDataUrl: dataUrl,
      });
      applySlot(data);
      setStatusFor(key, {
        tone: "ok",
        text: "Upload resized and compressed so the PDF stays fast.",
      });
    } catch (error) {
      setStatusFor(key, {
        tone: "error",
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function removeSlot(target: SlotTarget) {
    const key = slotKey(target);
    setBusyKey(key);
    setStatusFor(key, null);
    try {
      const data = await postSlot(target, { action: "remove" });
      applySlot(data);
      setStatusFor(key, {
        tone: "ok",
        text: "Switched this slot to a clean typographic opener. Other chapters are untouched.",
      });
    } catch (error) {
      setStatusFor(key, {
        tone: "error",
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function updateBlock(
    chapterIndex: number,
    action: "regenerate" | "update" | "remove",
    blockType?: VisualBlockType,
    visualBlock?: unknown,
  ) {
    setChartBusy(chapterIndex);
    setChartStatusFor(chapterIndex, null);
    try {
      const data = await apiJson<BlockResponse>(
        `/api/ebooks/${project.id}/visuals/block`,
        {
          method: "POST",
          body: JSON.stringify({
            chapterIndex,
            action,
            ...(blockType ? { blockType } : {}),
            ...(visualBlock !== undefined ? { visualBlock } : {}),
          }),
        },
      );
      onChapters((previous) =>
        previous.map((chapter) =>
          chapter.chapterIndex === chapterIndex
            ? { ...chapter, ...data.chapter }
            : chapter,
        ),
      );
      setEditingChart((current) => (current === chapterIndex ? null : current));
      onRefreshPreview();
      setChartStatusFor(chapterIndex, {
        tone: "ok",
        text: data.note ?? "Chart updated.",
      });
    } catch (error) {
      setChartStatusFor(chapterIndex, {
        tone: "error",
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setChartBusy((current) => (current === chapterIndex ? null : current));
    }
  }

  async function saveEditedChart(chapterIndex: number) {
    const raw = chartDraft[chapterIndex] ?? "";
    try {
      const parsed = JSON.parse(raw) as unknown;
      await updateBlock(chapterIndex, "update", undefined, parsed);
    } catch {
      setChartStatusFor(chapterIndex, {
        tone: "error",
        text: "Chart JSON is invalid. Fix the JSON syntax and save again.",
      });
    }
  }

  function stopRun() {
    stopRef.current = true;
    abortRef.current?.abort();
  }

  async function generateAllMissing() {
    if (run) return;
    const missing: SlotTarget[] = [];
    if (!project.coverImageUrl) missing.push({ target: "cover" });
    for (const chapter of ordered) {
      if (!chapter.featureImageUrl) {
        missing.push({ target: "chapter", chapterIndex: chapter.chapterIndex });
      }
    }
    if (missing.length === 0) {
      onNotice("Every slot already has artwork. Use Regenerate on a single slot to redo it.");
      return;
    }

    stopRef.current = false;
    setRun({ total: missing.length, done: 0 });
    onError(null);
    let done = 0;
    for (const target of missing) {
      if (stopRef.current) break;
      const controller = new AbortController();
      abortRef.current = controller;
      await regenerate(target, { signal: controller.signal });
      done += 1;
      setRun({ total: missing.length, done });
    }
    abortRef.current = null;
    setRun(null);
    onNotice(
      stopRef.current
        ? `Stopped after ${done} of ${missing.length} slot${missing.length === 1 ? "" : "s"}. Finished slots are saved.`
        : `Checked ${missing.length} slot${missing.length === 1 ? "" : "s"}, one request at a time.`,
    );
  }

  const runStages: ProgressStage[] = [
    {
      key: "missing-visuals",
      label: run
        ? `Slot ${Math.min(run.done + 1, run.total)} of ${run.total}`
        : "Art-directing visuals",
      detail:
        "Each slot cascades across Cloudflare FLUX → Pixabay → Unsplash → Pollinations.",
      expectedSeconds: 20,
    },
  ];

  function renderSlot(target: SlotTarget) {
    const key = slotKey(target);
    const chapter =
      target.target === "chapter"
        ? ordered.find((item) => item.chapterIndex === target.chapterIndex) ?? null
        : null;
    const imageUrl =
      target.target === "cover" ? project.coverImageUrl : chapter?.featureImageUrl ?? null;
    const storedStyle =
      target.target === "cover"
        ? null
        : chapter?.featureImageStyle ?? null;
    const style = styleDrafts[key] ?? storedStyle ?? activeDefault;
    const providerChoice = providerDrafts[key] ?? "auto";
    const inferred: SlotSource = target.target === "cover"
      ? project.coverImageSource ??
        (imageUrl ? (imageUrl.startsWith("http") ? "unsplash" : "flux") : "typographic")
      : chapter?.featureImageSource ??
        (imageUrl ? (imageUrl.startsWith("http") ? "unsplash" : "flux") : "typographic");
    const caption =
      target.target === "cover"
        ? project.outline?.subtitle || "Cover artwork"
        : chapter?.featureCaption ?? chapter?.summary ?? "";
    const label =
      target.target === "cover"
        ? "Cover"
        : `Chapter ${String(target.chapterIndex).padStart(2, "0")} · ${chapter?.title ?? ""}`;
    const slotBusy = busyKey === key;
    const pill = status[key];
    const blocks = chapter ? extractVisualBlocks(chapter.contentMarkdown).blocks : [];
    const currentBlock = blocks[0] ?? null;
    const selectedType =
      chartType[target.target === "chapter" ? target.chapterIndex : 0] ??
      currentBlock?.kind ??
      "bar_chart";

    return (
      <article
        key={key}
        className="min-w-0 rounded-xl border border-line bg-[#FAF9F7] p-3"
      >
        <div className="flex min-w-0 gap-3">
          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-white">
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageUrl}
                alt={`${label} artwork`}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 px-1 text-center text-[9px] font-semibold uppercase tracking-wide text-muted">
                <span className="font-serif text-lg leading-none text-ink">
                  {target.target === "cover"
                    ? "00"
                    : String(target.chapterIndex).padStart(2, "0")}
                </span>
                Typographic
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="min-w-0 truncate text-sm font-semibold">{label}</p>
              <span className={BADGE}>{badgeFor(inferred, style)}</span>
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted">
              {caption || "No caption yet."}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                className="btn-secondary btn-sm min-h-11"
                onClick={() => void regenerate(target)}
                disabled={busyKey !== null || run !== null}
              >
                {slotBusy ? "Generating…" : "Regenerate"}
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm min-h-11"
                onClick={() => void browsePixabay(target)}
                disabled={busyKey !== null || run !== null}
              >
                Pick Pixabay
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm min-h-11"
                onClick={() => void browseUnsplash(target)}
                disabled={busyKey !== null || run !== null}
              >
                Pick Unsplash
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm min-h-11"
                onClick={() => fileRefs.current[key]?.click()}
                disabled={busyKey !== null || run !== null}
              >
                Upload
              </button>
              {imageUrl ? (
                <button
                  type="button"
                  className="btn-secondary btn-sm min-h-11"
                  onClick={() => void removeSlot(target)}
                  disabled={busyKey !== null || run !== null}
                >
                  Remove
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <input
          ref={(node) => {
            fileRefs.current[key] = node;
          }}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(target, file);
          }}
        />

        <details className="mt-2 rounded-lg border border-line bg-white">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-xs font-semibold">
            Customize prompt, style &amp; provider
          </summary>
          <div className="space-y-2 border-t border-line p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Style
                <select
                  className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-2.5 text-sm font-normal normal-case tracking-normal text-ink"
                  value={style}
                  onChange={(event) =>
                    setStyleDrafts((current) => ({
                      ...current,
                      [key]: event.target.value as VisualStyleId,
                    }))
                  }
                >
                  {VISUAL_STYLES.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Provider override
                <select
                  className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-2.5 text-sm font-normal normal-case tracking-normal text-ink"
                  value={providerChoice}
                  onChange={(event) =>
                    setProviderDrafts((current) => ({
                      ...current,
                      [key]: event.target.value as ProviderChoice,
                    }))
                  }
                >
                  {PROVIDER_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Prompt
              <textarea
                rows={3}
                maxLength={600}
                className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-sm font-normal normal-case tracking-normal text-ink"
                placeholder={`Leave blank for a scene built from ${label} and the book palette.`}
                value={
                  promptDrafts[key] ??
                  (target.target === "chapter" ? chapter?.featureImagePrompt ?? "" : "")
                }
                onChange={(event) =>
                  setPromptDrafts((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
              />
            </label>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px]">
              <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Pixabay / Unsplash search query
                <input
                  type="text"
                  className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-2.5 text-sm font-normal normal-case tracking-normal text-ink"
                  placeholder="minimalist workspace illustration"
                  value={queryDrafts[key] ?? ""}
                  onChange={(event) =>
                    setQueryDrafts((current) => ({
                      ...current,
                      [key]: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Pixabay type
                <select
                  className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-2.5 text-sm font-normal normal-case tracking-normal text-ink"
                  value={pixabayTypeDrafts[key] ?? "all"}
                  onChange={(event) =>
                    setPixabayTypeDrafts((current) => ({
                      ...current,
                      [key]: event.target.value as PixabayImageType,
                    }))
                  }
                >
                  {PIXABAY_TYPES.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </details>

        {pill ? (
          <p
            className={cn(
              "mt-2 rounded-lg border px-2.5 py-2 text-[11px] leading-4",
              pill.tone === "error" ? PILL_ERROR : PILL_OK,
            )}
          >
            {pill.text}
          </p>
        ) : null}

        {stockPicker?.key === key ? (
          <div className="mt-2 rounded-lg border border-line bg-white p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                {stockPicker.source === "pixabay" ? "Pixabay" : "Unsplash"} · {stockPicker.query}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {stockPicker.source === "pixabay"
                  ? PIXABAY_TYPES.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={cn(
                          "rounded px-2 py-0.5 text-[10px] font-semibold",
                          stockPicker.imageType === opt.id
                            ? "bg-accentSoft text-accent"
                            : "text-muted hover:text-ink",
                        )}
                        onClick={() => {
                          setPixabayTypeDrafts((prev) => ({ ...prev, [key]: opt.id }));
                          void browsePixabay(target, opt.id);
                        }}
                      >
                        {opt.label}
                      </button>
                    ))
                  : null}
                <button
                  type="button"
                  className="text-[11px] font-semibold text-muted"
                  onClick={() => setStockPicker(null)}
                >
                  Close
                </button>
              </div>
            </div>
            {stockPicker.photos.length === 0 ? (
              <p className="mt-2 text-[11px] text-muted">
                No images matched. Adjust your search query and try again.
              </p>
            ) : (
              <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {stockPicker.photos.map((photo) => (
                  <button
                    key={photo.id}
                    type="button"
                    className="relative aspect-square min-h-11 overflow-hidden rounded-md border border-line"
                    title={photo.photographer ?? photo.alt}
                    onClick={() => void pickStock(target, stockPicker.source, photo)}
                    disabled={busyKey !== null}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.thumbUrl}
                      alt={photo.alt}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1 py-0.5 text-[9px] text-white">
                      {photo.photographer ?? stockPicker.source}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {target.target === "chapter" ? (
          <div className="mt-2 rounded-lg border border-dashed border-line bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold">Chapter chart &amp; diagram</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className={BADGE}>
                    {currentBlock ? visualBlockLabel(currentBlock.kind) : "No chart"}
                  </span>
                  {currentBlock ? (
                    <span className="min-w-0 truncate text-[11px] text-muted">
                      {currentBlock.title}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <select
                  aria-label="Chart type"
                  className="min-h-11 rounded-lg border border-line bg-white px-2 text-xs"
                  value={selectedType}
                  onChange={(event) => {
                    const next = event.target.value as VisualBlockType;
                    setChartType((current) => ({
                      ...current,
                      [target.chapterIndex]: next,
                    }));
                    void updateBlock(target.chapterIndex, "regenerate", next);
                  }}
                  disabled={chartBusy === target.chapterIndex || busyKey !== null}
                >
                  {VISUAL_BLOCK_TYPES.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-secondary btn-sm min-h-11"
                  onClick={() =>
                    void updateBlock(target.chapterIndex, "regenerate", selectedType)
                  }
                  disabled={chartBusy === target.chapterIndex || busyKey !== null}
                >
                  {chartBusy === target.chapterIndex
                    ? "Building…"
                    : currentBlock
                      ? "Regenerate Chart"
                      : "Add Chart"}
                </button>
                {currentBlock ? (
                  <>
                    <button
                      type="button"
                      className="btn-secondary btn-sm min-h-11"
                      onClick={() => {
                        if (editingChart === target.chapterIndex) {
                          setEditingChart(null);
                        } else {
                          setChartDraft((prev) => ({
                            ...prev,
                            [target.chapterIndex]: JSON.stringify(currentBlock, null, 2),
                          }));
                          setEditingChart(target.chapterIndex);
                        }
                      }}
                      disabled={chartBusy === target.chapterIndex || busyKey !== null}
                    >
                      {editingChart === target.chapterIndex ? "Close Editor" : "Edit Chart"}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm min-h-11"
                      onClick={() => void updateBlock(target.chapterIndex, "remove")}
                      disabled={chartBusy === target.chapterIndex || busyKey !== null}
                    >
                      Hide Chart
                    </button>
                  </>
                ) : null}
              </div>
            </div>
            {editingChart === target.chapterIndex ? (
              <div className="mt-2 space-y-2 border-t border-line pt-2">
                <textarea
                  rows={6}
                  className="w-full rounded-lg border border-line bg-[#FAF9F7] p-2 font-mono text-xs text-ink"
                  value={chartDraft[target.chapterIndex] ?? ""}
                  onChange={(event) =>
                    setChartDraft((prev) => ({
                      ...prev,
                      [target.chapterIndex]: event.target.value,
                    }))
                  }
                />
                <button
                  type="button"
                  className="btn-primary btn-sm min-h-11"
                  onClick={() => void saveEditedChart(target.chapterIndex)}
                  disabled={chartBusy === target.chapterIndex}
                >
                  Save Chart Changes
                </button>
              </div>
            ) : null}
            {chartStatus[target.chapterIndex] ? (
              <p
                className={cn(
                  "mt-2 rounded-lg border px-2.5 py-2 text-[11px] leading-4",
                  chartStatus[target.chapterIndex].tone === "error" ? PILL_ERROR : PILL_OK,
                )}
              >
                {chartStatus[target.chapterIndex].text}
              </p>
            ) : null}
          </div>
        ) : null}
      </article>
    );
  }

  return (
    <div className="card mt-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Visuals &amp; illustrations studio</p>
          <p className="mt-1 max-w-[62ch] text-xs leading-5 text-muted">
            One cover and one banner per chapter, each editable on its own. Regenerate cascades
            across Cloudflare FLUX → Pixabay → Unsplash → Pollinations, or pick from 6 Pixabay
            photos/illustrations/vectors or Unsplash thumbnails (embedded as base64 in PDFs).
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary btn-sm min-h-11"
          onClick={onRefreshPreview}
        >
          Refresh preview
        </button>
      </div>

      {providers.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {providers.map((provider) => (
            <span
              key={provider.id}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold",
                provider.configured
                  ? "border-[#BFDCCF] bg-accentSoft text-accent"
                  : "border-line bg-[#F7F5F1] text-muted",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  provider.configured ? "bg-accent" : "bg-[#C9C4BA]",
                )}
              />
              {provider.label}:{" "}
              {provider.keyless
                ? "Keyless Ready"
                : provider.configured
                  ? "Ready"
                  : "Optional"}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="block min-w-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
          Book visual style default
          <select
            className="mt-1 min-h-11 w-full rounded-lg border border-line bg-white px-2.5 text-sm font-normal normal-case tracking-normal text-ink"
            value={activeDefault}
            onChange={(event) =>
              void chooseDefaultStyle(event.target.value as VisualStyleId)
            }
            disabled={savingStyle || run !== null}
          >
            {VISUAL_STYLES.map((style) => (
              <option key={style.id} value={style.id}>
                {style.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary btn-sm min-h-11"
            onClick={() => void generateAllMissing()}
            disabled={run !== null || busyKey !== null || ordered.length === 0}
          >
            {run ? `Generating ${run.done}/${run.total}…` : "Generate All Missing Visuals"}
          </button>
          {run ? (
            <button
              type="button"
              className="btn-secondary btn-sm min-h-11"
              onClick={stopRun}
            >
              Stop
            </button>
          ) : null}
        </div>
      </div>
      <p className="mt-2 text-[11px] leading-4 text-muted">
        {visualStyleMeta(activeDefault).blurb} · Each slot runs independently and updates the live
        PDF preview immediately.
      </p>

      <LiveActionLoader
        title="Generating missing visuals"
        stages={runStages}
        isRunning={run !== null}
      />

      <div className="mt-4 grid gap-3">
        {renderSlot({ target: "cover" })}
        {ordered.map((chapter) =>
          renderSlot({ target: "chapter", chapterIndex: chapter.chapterIndex }),
        )}
      </div>
    </div>
  );
}
