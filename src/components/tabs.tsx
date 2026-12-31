"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export type TabDef = { id: string; label: string; shortLabel?: string; icon?: LucideIcon; badge?: string | number; content: ReactNode };

/**
 * Accessible tabs: `focusgroup="tablist nomemory"` gives arrow-key navigation and a single tab stop
 * (polyfilled where unsupported). Selection follows focus. Inactive panels use hidden="until-found" so
 * find-in-page can still reveal them, and `beforematch` syncs the selection when it does.
 */
export function Tabs({ tabs, label, initial }: { tabs: TabDef[]; label: string; initial?: string }) {
  const [selected, setSelected] = useState(initial ?? tabs[0]?.id);
  const listRef = useRef<HTMLDivElement>(null);
  const panelsRef = useRef<HTMLDivElement>(null);
  const base = useId();

  // Load the focusgroup polyfill only when the browser lacks native support.
  useEffect(() => {
    const list = listRef.current;
    if (!list || Object.hasOwn(HTMLElement.prototype, "focusGroup")) return;
    let cancelled = false;
    void import("@microsoft/focusgroup-polyfill").then(({ polyfill }) => {
      if (!cancelled) polyfill(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Find-in-page revealed a hidden panel: make its tab the selected one.
  useEffect(() => {
    const root = panelsRef.current;
    if (!root) return;
    const onMatch = (e: Event) => {
      const panel = (e.target as HTMLElement).closest<HTMLElement>("[data-tab-id]");
      if (panel?.dataset.tabId) setSelected(panel.dataset.tabId);
    };
    root.addEventListener("beforematch", onMatch);
    return () => root.removeEventListener("beforematch", onMatch);
  }, []);

  // Keep the selected tab visible in a horizontally scrolling tablist.
  useEffect(() => {
    const tab = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    tab?.scrollIntoView({ block: "nearest", inline: "nearest", container: "nearest" } as ScrollIntoViewOptions);
  }, [selected]);

  return (
    <div>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        {...({ focusgroup: "tablist nomemory" } as object)}
        className="flex overflow-x-auto border-b border-line [scrollbar-width:none]"
      >
        {tabs.map((t) => {
          const isSel = t.id === selected;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`${base}-tab-${t.id}`}
              aria-selected={isSel}
              {...(isSel ? { focusgroupstart: "" } : {})}
              onClick={() => setSelected(t.id)}
              onFocus={() => setSelected(t.id)}
              className={`inline-flex flex-none items-center gap-2 px-3 py-2.5 text-sm sm:px-4 transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                isSel ? "text-white" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {t.icon && <t.icon aria-hidden className={`size-4 ${isSel ? "text-accent" : ""}`} />}
              {t.shortLabel ? (
                <>
                  <span className="sm:hidden">{t.shortLabel}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </>
              ) : (
                t.label
              )}
              {t.badge !== undefined && (
                <span className="rounded-full bg-zinc-800 px-1.5 font-mono text-[11px] text-zinc-400">{t.badge}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* All panels share one grid cell so hidden="until-found" panels don't add layout gaps. */}
      <div ref={panelsRef} className="grid grid-cols-[minmax(0,1fr)]">
        {tabs.map((t) => {
          const isSel = t.id === selected;
          return (
            <div
              key={t.id}
              role="tabpanel"
              data-tab-id={t.id}
              aria-labelledby={`${base}-tab-${t.id}`}
              tabIndex={isSel ? 0 : undefined}
              {...({ hidden: isSel ? undefined : "until-found" } as object)}
              className="[grid-area:1/1] focus-visible:outline-none"
            >
              <div className="pt-6">{t.content}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
