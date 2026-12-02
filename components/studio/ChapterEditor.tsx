"use client";

import { useState } from "react";
import type { EbookChapter } from "@/lib/types";

export interface ChapterEditPayload {
  title: string;
  summary: string;
  contentMarkdown: string;
}

export function ChapterEditor({
  chapter,
  saving,
  onSave,
  onCancel,
}: {
  chapter: EbookChapter;
  saving: boolean;
  onSave: (payload: ChapterEditPayload) => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(chapter.title);
  const [summary, setSummary] = useState(chapter.summary);
  const [value, setValue] = useState(chapter.contentMarkdown);

  return (
    <div className="mt-3 space-y-3">
      <div>
        <label htmlFor={`chapter-title-${chapter.chapterIndex}`} className="label">
          Chapter title
        </label>
        <input
          id={`chapter-title-${chapter.chapterIndex}`}
          className="input mt-1"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={140}
        />
      </div>
      <div>
        <label htmlFor={`chapter-summary-${chapter.chapterIndex}`} className="label">
          Chapter promise
        </label>
        <input
          id={`chapter-summary-${chapter.chapterIndex}`}
          className="input mt-1"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          maxLength={320}
        />
      </div>
      <div>
        <label htmlFor={`chapter-body-${chapter.chapterIndex}`} className="label">
          Chapter markdown
        </label>
        <textarea
          id={`chapter-body-${chapter.chapterIndex}`}
          className="mt-1 min-h-[340px] w-full rounded-lg border border-line bg-paper px-3 py-2.5 font-mono text-[13px] leading-6 text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          spellCheck={false}
        />
      </div>
      <p className="text-[11px] leading-5 text-muted">
        Markdown is supported. Links that were not in the verified research are removed on save.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary btn-sm"
          disabled={saving || !title.trim()}
          onClick={() =>
            void onSave({
              title: title.trim(),
              summary: summary.trim(),
              contentMarkdown: value,
            })
          }
        >
          {saving ? "Saving…" : "Save chapter"}
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  );
}
