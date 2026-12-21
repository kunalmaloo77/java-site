"use client";

import { Network } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

type Props = {
  /** Mermaid source, optionally starting with a "---\ntitle: …\n---" block. */
  source: string;
  caption?: string;
  defaultOpen?: boolean;
};

const FRONTMATTER = /^\s*---\s*\ntitle:\s*(.+?)\s*\n---\s*\n/;

/** Mermaid needs concrete colors, so resolve the light-dark() palette from globals.css. */
function themeVariables() {
  const probe = document.body.appendChild(document.createElement("span"));
  const color = (name: string) => {
    probe.style.color = `var(--color-${name})`;
    return getComputedStyle(probe).color;
  };
  const panel = color("panel");
  const panel2 = color("panel-2");
  const code = color("code");
  const line = color("line");
  const text = color("zinc-200");
  const muted = color("zinc-500");
  const accent = color("accent");
  const java = color("java");
  const variables = {
    darkMode: getComputedStyle(probe).colorScheme === "dark",
    fontFamily: getComputedStyle(document.body).fontFamily,
    fontSize: "14px",
    background: code,
    textColor: text,
    titleColor: text,
    lineColor: muted,
    primaryColor: panel2,
    primaryTextColor: text,
    primaryBorderColor: accent,
    secondaryColor: panel,
    secondaryBorderColor: java,
    secondaryTextColor: text,
    tertiaryColor: panel,
    tertiaryBorderColor: line,
    tertiaryTextColor: text,
    mainBkg: panel2,
    nodeBorder: accent,
    clusterBkg: panel,
    clusterBorder: line,
    edgeLabelBackground: code,
    actorBkg: panel2,
    actorBorder: accent,
    actorTextColor: text,
    actorLineColor: line,
    signalColor: muted,
    signalTextColor: text,
    noteBkgColor: panel,
    noteBorderColor: java,
    noteTextColor: text,
    attributeBackgroundColorOdd: panel,
    rowOdd: panel,
    rowEven: panel2,
    attributeBackgroundColorEven: panel2,
  };
  probe.remove();
  return variables;
}

/** Re-runs the callback when the theme toggle or the OS changes the color scheme. */
function onSchemeChange(callback: () => void) {
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", callback);
  const meta = document.querySelector('meta[name="color-scheme"]');
  const observer = new MutationObserver(callback);
  if (meta) observer.observe(meta, { attributes: true });
  return () => {
    media.removeEventListener("change", callback);
    observer.disconnect();
  };
}

// initialize() is global, so renders run one at a time.
let queue: Promise<unknown> = Promise.resolve();

function renderSvg(id: string, source: string): Promise<string> {
  const job = queue.then(async () => {
    const { default: mermaid } = await import("mermaid");
    await document.fonts.ready; // node sizes are measured from the text
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      theme: "base",
      themeVariables: themeVariables(),
      // Natural size: wide diagrams scroll on phones instead of shrinking to unreadable text.
      flowchart: { useMaxWidth: false, curve: "basis" },
      sequence: { useMaxWidth: false, mirrorActors: false, wrap: true, width: 130, actorMargin: 30, diagramMarginX: 10 },
      er: { useMaxWidth: false },
      class: { useMaxWidth: false, hideEmptyMembersBox: true },
    });
    return (await mermaid.render(id, source)).svg;
  });
  queue = job.catch(() => {});
  return job;
}

/** Collapsible Mermaid diagram (native <details>). The library loads when one is first opened. */
export function Diagram({ source, caption, defaultOpen = true }: Props) {
  const title = FRONTMATTER.exec(source)?.[1] ?? "Diagram";
  const body = source.replace(FRONTMATTER, "").trim();
  const id = `mermaid-${useId().replace(/[^\w-]/g, "")}`;
  const [open, setOpen] = useState(defaultOpen);
  const [result, setResult] = useState<{ source: string; svg: string | null }>();
  const run = useRef(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const draw = () => {
      renderSvg(`${id}-${run.current++}`, body).then(
        (svg) => !cancelled && setResult({ source: body, svg }),
        () => !cancelled && setResult({ source: body, svg: null }),
      );
    };
    draw();
    const unsubscribe = onSchemeChange(draw);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [open, body, id]);

  const current = result?.source === body ? result : undefined;

  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group rounded-lg border border-line bg-code">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium text-accent marker:hidden [&::-webkit-details-marker]:hidden">
        <Network aria-hidden className="size-4 shrink-0" />
        <span>{title}</span>
        <span aria-hidden className="ml-auto text-xs text-zinc-500 group-open:hidden">show</span>
        <span aria-hidden className="ml-auto hidden text-xs text-zinc-500 group-open:inline">hide</span>
      </summary>
      <div className="border-t border-line">
        <div role="region" aria-label={title} tabIndex={0} className="overflow-x-auto p-4 focus-visible:outline-2 focus-visible:outline-accent">
          {current?.svg ? (
            <div className="mx-auto w-max" dangerouslySetInnerHTML={{ __html: current.svg }} />
          ) : current ? (
            <pre className="font-mono text-[12.5px] leading-5 text-zinc-300">{body}</pre>
          ) : (
            <p className="py-8 text-center text-sm text-zinc-500">Drawing diagram…</p>
          )}
        </div>
        {caption && <p className="border-t border-line px-4 py-2 text-xs text-zinc-500">{caption}</p>}
      </div>
    </details>
  );
}
