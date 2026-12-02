"use client";

import { useEffect } from "react";

interface DeleteProjectDialogProps {
  open: boolean;
  title: string;
  kind: "ebook" | "side_hustle";
  deleting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteProjectDialog({
  open,
  title,
  kind,
  deleting,
  error,
  onCancel,
  onConfirm,
}: DeleteProjectDialogProps) {
  useEffect(() => {
    if (!open || deleting) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, deleting, onCancel]);

  if (!open) return null;

  const description =
    kind === "ebook"
      ? "This permanently removes the book, its chapters, visuals, and launch kit."
      : "This permanently removes this package, its output assets, and any linked staged listing.";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-project-title"
      onClick={() => {
        if (!deleting) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-xl border border-line bg-paper p-5 shadow-xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <h2
          id="delete-project-title"
          className="break-words font-serif text-xl leading-snug text-ink"
        >
          Delete &lsquo;{title}&rsquo;?
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted">{description}</p>

        {error ? (
          <p className="mt-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-xs text-[#8C3A2B]">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn-secondary min-h-11 w-full sm:w-auto"
            onClick={onCancel}
            disabled={deleting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#A33327] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#89281D] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            onClick={onConfirm}
            disabled={deleting}
          >
            {deleting ? (
              <svg
                className="h-4 w-4 animate-spin"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="3"
                />
                <path
                  className="opacity-85"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
                />
              </svg>
            ) : null}
            <span>{deleting ? "Deleting…" : "Delete Project"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
