"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { DeleteProjectDialog } from "./DeleteProjectDialog";

interface DeleteProjectButtonProps {
  id: string;
  title: string;
  kind: "ebook" | "side_hustle";
  /** Show text label beside trash icon (e.g. inside studio top bar). */
  showLabel?: boolean;
  /** Redirect path after successful delete (e.g. "/ebooks"). */
  redirectTo?: string;
  onDeleted?: (deletedId: string) => void;
  className?: string;
}

export function DeleteProjectButton({
  id,
  title,
  kind,
  showLabel = false,
  redirectTo,
  onDeleted,
  className,
}: DeleteProjectButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const endpoint = kind === "ebook" ? `/api/ebooks/${id}` : `/api/side-hustles/${id}`;

  async function handleConfirmDelete() {
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch(endpoint, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!response.ok || data.ok === false) {
        throw new Error(data.error || `Delete failed (HTTP ${response.status}).`);
      }

      setOpen(false);
      onDeleted?.(id);
      if (redirectTo) {
        router.push(redirectTo);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        aria-label={`Delete ${title}`}
        title={`Delete ${title}`}
        className={cn(
          "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-transparent px-2.5 text-xs font-medium text-muted transition-colors hover:border-[#E6C9C4] hover:bg-[#FBF0EE] hover:text-[#8C3A2B]",
          className,
        )}
      >
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 6h18" />
          <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
        </svg>
        {showLabel ? <span>Delete</span> : null}
      </button>

      <DeleteProjectDialog
        open={open}
        title={title}
        kind={kind}
        deleting={deleting}
        error={error}
        onCancel={() => {
          if (!deleting) setOpen(false);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  );
}
