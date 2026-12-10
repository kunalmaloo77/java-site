"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { COLOR_SCHEME_KEY } from "@/lib/theme";

type Scheme = "light" | "dark";

const systemScheme = (): Scheme => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

function readStored(): Scheme | null {
  try {
    const v = localStorage.getItem(COLOR_SCHEME_KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

function applyScheme(stored: Scheme | null) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) meta.content = stored ?? "light dark";
}

/**
 * Two-state toggle: "follow the system" and "the opposite of the system". Choosing the scheme the
 * OS already uses clears the override instead of pinning it. Which icon shows is decided by CSS
 * (.scheme-*-only in globals.css), so the button needs no state and works before hydration.
 */
export function ThemeToggle() {
  // Keep tabs in sync when the override changes elsewhere.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === COLOR_SCHEME_KEY || e.key === null) applyScheme(readStored());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function toggle() {
    const system = systemScheme();
    const rendered = readStored() ?? system;
    const target: Scheme = rendered === "dark" ? "light" : "dark";
    const next = target === system ? null : target;
    try {
      if (next) localStorage.setItem(COLOR_SCHEME_KEY, next);
      else localStorage.removeItem(COLOR_SCHEME_KEY);
    } catch {
      /* storage blocked: still switch for this page view */
    }
    applyScheme(next);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span className="scheme-dark-only">
        <Sun aria-hidden className="size-4" />
        <span className="sr-only">Switch to light theme</span>
      </span>
      <span className="scheme-light-only">
        <Moon aria-hidden className="size-4" />
        <span className="sr-only">Switch to dark theme</span>
      </span>
    </button>
  );
}
