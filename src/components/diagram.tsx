import { Network } from "lucide-react";

/** Collapsible architecture diagram (native <details>: keyboard + find-in-page friendly). */
export function Diagram({ source, defaultOpen = true }: { source: string; defaultOpen?: boolean }) {
  const lines = source.replace(/\n+$/, "").split("\n");
  const [title, ...body] = lines[0]?.trim() && !/[─│►▼┌└]/.test(lines[0]) ? lines : ["Architecture diagram", ...lines];
  return (
    <details open={defaultOpen} className="group rounded-lg border border-accent/25 bg-accent/[0.04]">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium text-accent marker:hidden [&::-webkit-details-marker]:hidden">
        <Network aria-hidden className="size-4" />
        <span>{title.trim()}</span>
        <span aria-hidden className="ml-auto text-xs text-zinc-500 group-open:hidden">show</span>
        <span aria-hidden className="ml-auto hidden text-xs text-zinc-500 group-open:inline">hide</span>
      </summary>
      <pre tabIndex={0} className="overflow-x-auto border-t border-accent/15 px-4 py-3 font-mono text-[12.5px] leading-5 text-emerald-100/90">
        {body.join("\n").replace(/^\n+/, "")}
      </pre>
    </details>
  );
}
