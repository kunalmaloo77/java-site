"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Native modal <dialog> opened with showModal(): the browser provides the inert page, focus
 * containment, top layer, Esc / back-gesture dismissal and focus return. No role/aria-modal needed.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = "md",
  side,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  size?: "md" | "lg";
  /** Render as a navigation drawer from the left edge. */
  side?: "left";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const shape =
    side === "left"
      ? "m-0 h-dvh max-h-dvh w-[min(20rem,88vw)] rounded-none border-r"
      : `mx-auto mb-0 mt-auto max-h-[92dvh] w-full max-w-full rounded-t-2xl border sm:m-auto sm:max-h-[min(90dvh,56rem)] sm:rounded-xl ${
          size === "lg" ? "sm:w-[min(48rem,calc(100vw-2rem))]" : "sm:w-[min(32rem,calc(100vw-2rem))]"
        }`;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      {...({ closedby: "any" } as object)}
      className={`${shape} overflow-y-auto border-line bg-panel p-0 text-zinc-200 shadow-2xl shadow-black/60 backdrop:bg-black/60`}
    >
      <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-panel px-4 py-3.5 sm:px-5 sm:py-4">
        <div>
          <h1 id={titleId} className="text-base font-semibold text-white">
            {title}
          </h1>
          {description && (
            <p id={descId} className="mt-1 text-sm text-zinc-400">
              {description}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Close dialog"
          className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <div className="px-4 py-4 sm:px-5">{open ? children : null}</div>
    </dialog>
  );
}
