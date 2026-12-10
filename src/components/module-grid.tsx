"use client";

import { ArrowRight, CheckCircle2, CircleHelp, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { ProgressBar } from "./progress-bar";
import { useProgress } from "./progress-provider";

export function ModuleGrid() {
  const { modules, moduleProgress, progress } = useProgress();
  return (
    <ol className="grid gap-3 md:grid-cols-2">
      {modules.map((m) => {
        const pct = moduleProgress(m.id) * 100;
        const done = progress.completedModuleIds.includes(m.id);
        return (
          <li key={m.id}>
            <Link
              href={`/modules/${m.slug}`}
              className={`group flex h-full flex-col rounded-xl border bg-panel p-4 transition hover:-translate-y-0.5 hover:border-zinc-600 focus-visible:outline-2 focus-visible:outline-accent ${
                m.slug.includes("concurrency") ? "border-java/40" : "border-line"
              }`}
            >
              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono text-zinc-500">Module {m.orderIndex}</span>
                {m.slug.includes("concurrency") && (
                  <span className="rounded-full bg-java/15 px-2 py-0.5 font-medium text-amber-200">Critical</span>
                )}
                {done && (
                  <span className="ml-auto inline-flex items-center gap-1 text-accent">
                    <CheckCircle2 aria-hidden className="size-3.5" /> Done
                  </span>
                )}
              </div>
              <h3 className="mt-2 font-semibold text-white">{m.title}</h3>
              <p className="mt-1 line-clamp-3 flex-1 text-sm text-zinc-400">{m.summary}</p>
              <div className="mt-4 flex items-center gap-3 text-xs text-zinc-500">
                <span className="inline-flex items-center gap-1">
                  <CircleHelp aria-hidden className="size-3.5" /> {m.quizCount} quiz
                </span>
                <span className="inline-flex items-center gap-1">
                  <MessagesSquare aria-hidden className="size-3.5" /> {m.interviewCount} interview
                </span>
                <span className="ml-auto font-mono text-zinc-400">{Math.round(pct)}%</span>
                <ArrowRight aria-hidden className="size-4 text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-accent" />
              </div>
              <ProgressBar value={pct} label={`${m.title} progress`} className="mt-2" />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
