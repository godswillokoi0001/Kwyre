"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export function InlineEdit({
  value,
  onSave,
  label,
  placeholder = "Untitled",
  className,
}: {
  value: string;
  onSave: (next: string) => Promise<void>;
  label: string;
  placeholder?: string;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [editing, value]);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  async function commit() {
    const next = draft.trim();
    if (saving) return;
    if (!next) {
      setError("A title is required.");
      return;
    }
    if (next === value.trim()) {
      setEditing(false);
      setError(null);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(next);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="min-w-0 flex-1">
        <input
          ref={inputRef}
          aria-label={`${label} name`}
          className={cn("input h-11 min-h-11 py-1.5 font-serif text-lg", className)}
          value={draft}
          maxLength={160}
          disabled={saving}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void commit();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              setDraft(value);
              setError(null);
              setEditing(false);
            }
          }}
        />
        <p className={cn("mt-1 text-[11px]", error ? "text-[#8C3A2B]" : "text-muted")}>
          {error ?? (saving ? "Saving…" : "Enter to save · Esc to cancel")}
        </p>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(value);
        setError(null);
        setEditing(true);
      }}
      title={`Rename ${label}`}
      className={cn(
        "group flex min-h-11 min-w-0 items-start gap-1.5 rounded-md text-left transition-colors hover:text-accent",
        className,
      )}
    >
      <span className="min-w-0 line-clamp-2 break-words text-left">
        {value.trim() || placeholder}
      </span>
      <svg
        viewBox="0 0 20 20"
        aria-hidden="true"
        className="mt-1 h-3.5 w-3.5 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        <path d="M12.5 4.2l3.3 3.3M4 16l.7-3.2 8.9-8.9 3.3 3.3-8.9 8.9z" />
      </svg>
      <span className="sr-only">Rename {label}</span>
    </button>
  );
}
