"use client";

import { Check, Copy, FileCode2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { guessLang, normalizeLang, tokenize, TOKEN_CLASS } from "@/lib/highlight";

type Props = {
  code: string;
  lang?: string | null;
  fileName?: string;
  /** Show line numbers (default true for multi-line code). */
  lineNumbers?: boolean;
  className?: string;
  maxHeight?: string;
};

export function CodeBlock({ code, lang, fileName, lineNumbers, className = "", maxHeight }: Props) {
  const language = lang ? normalizeLang(lang) : guessLang(code);
  const source = code.replace(/\n+$/, "");
  const lines = useMemo(() => {
    // Split tokens into lines so line numbers stay aligned.
    const out: { type: keyof typeof TOKEN_CLASS; text: string }[][] = [[]];
    for (const t of tokenize(source, language)) {
      const parts = t.text.split("\n");
      parts.forEach((p, idx) => {
        if (idx > 0) out.push([]);
        if (p) out[out.length - 1].push({ type: t.type, text: p });
      });
    }
    return out;
  }, [source, language]);
  const showNumbers = lineNumbers ?? lines.length > 3;
  const label = fileName ?? (language === "text" ? "diagram" : language);

  return (
    <figure className={`group overflow-hidden rounded-lg border border-line bg-code ${className}`}>
      <figcaption className="flex items-center justify-between gap-2 border-b border-line bg-panel-2/60 px-3 py-1.5 text-xs text-zinc-400">
        <span className="flex min-w-0 items-center gap-1.5 font-mono">
          <FileCode2 aria-hidden className="size-3.5 shrink-0 text-java" />
          <span className="truncate">{label}</span>
        </span>
        <CopyButton text={source} label={fileName ? `Copy ${fileName}` : `Copy ${language} code`} />
      </figcaption>
      <pre
        tabIndex={0}
        className="overflow-auto py-3 font-mono text-[12px] leading-6 sm:text-[13px] focus-visible:outline-2 focus-visible:outline-accent"
        style={maxHeight ? { maxHeight } : undefined}
      >
        <code className="block min-w-max">
          {lines.map((line, i) => (
            <span key={i} className="block px-3 hover:bg-white/[0.025] sm:px-4">
              {showNumbers && (
                <span aria-hidden className="mr-3 inline-block w-6 select-none text-right text-zinc-600 sm:mr-4">
                  {i + 1}
                </span>
              )}
              {line.length === 0 ? "​" : line.map((t, j) => (
                <span key={j} className={TOKEN_CLASS[t.type]}>
                  {t.text}
                </span>
              ))}
            </span>
          ))}
        </code>
      </pre>
    </figure>
  );
}

/** Copy button with a role="status" bubble OUTSIDE the button (a button's children aren't announced). */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    if (timer.current) clearTimeout(timer.current);
    setMessage("");
    let ok = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      ok = false; // insecure context or permission denied: show the failure, don't hide it
    }
    setState(ok ? "copied" : "failed");
    requestAnimationFrame(() => setMessage(ok ? "Copied" : "Copy failed"));
    timer.current = setTimeout(() => {
      setState("idle");
      setMessage("");
    }, 2000);
  }

  return (
    <span className="relative flex items-center">
      <span role="status" className="copy-tip pointer-events-none absolute right-full mr-2 whitespace-nowrap rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] text-zinc-100">
        {message}
      </span>
      <button
        type="button"
        onClick={copy}
        aria-label={label}
        className="inline-flex min-h-6 min-w-6 items-center justify-center gap-1 rounded border border-line bg-panel px-1.5 text-zinc-300 transition hover:border-zinc-500 hover:text-white focus-visible:outline-2 focus-visible:outline-accent"
      >
        {state === "copied" ? (
          <Check aria-hidden className="size-3.5 text-accent" />
        ) : (
          <Copy aria-hidden className="size-3.5" />
        )}
      </button>
    </span>
  );
}
