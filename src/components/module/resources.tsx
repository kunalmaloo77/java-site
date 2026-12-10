import { ExternalLink, FileText, PlayCircle } from "lucide-react";
import type { CuratedResource } from "@/lib/types";

export function Resources({ resources }: { resources: CuratedResource[] }) {
  return (
    <section aria-labelledby="refs-heading" className="mx-auto max-w-4xl">
      <div className="rounded-xl border border-line bg-panel">
        <div className="border-b border-line px-4 py-3.5 sm:px-5 sm:py-4">
          <h2 id="refs-heading" className="font-semibold text-white">Deep Dive References</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Hand-picked docs and videos from trusted Java/Spring sources. YouTube links open a channel-scoped search,
            so they keep working when videos are re-uploaded.
          </p>
        </div>
        <ul className="divide-y divide-line">
          {resources.map((r) => {
            const yt = r.resourceType === "YOUTUBE";
            return (
              <li key={r.id}>
                <a
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-start gap-3 px-4 py-3.5 transition sm:gap-4 sm:px-5 sm:py-4 hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                  <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg ${yt ? "bg-red-500/10 text-red-400" : "bg-sky-500/10 text-sky-300"}`}>
                    {yt ? <PlayCircle aria-hidden className="size-5" /> : <FileText aria-hidden className="size-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`rounded-full border px-2 py-0.5 font-medium ${yt ? "border-red-500/30 text-red-300" : "border-sky-500/30 text-sky-300"}`}>
                        {yt ? "YouTube Video" : "Article/Docs"}
                      </span>
                      <span className="text-zinc-400">{r.sourceName}</span>
                      <span className="font-mono text-zinc-500">{r.durationLabel}</span>
                    </span>
                    <span className="mt-1.5 block font-medium text-zinc-100 group-hover:text-white group-hover:underline">{r.title}</span>
                    {r.topicFocus && <span className="mt-0.5 block text-sm text-zinc-500">Focus: {r.topicFocus}</span>}
                  </span>
                  <ExternalLink aria-hidden className="mt-1 size-4 shrink-0 text-zinc-600 group-hover:text-zinc-300" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
