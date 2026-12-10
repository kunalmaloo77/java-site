"use client";

import { CheckCircle2, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { ProgressBar } from "./progress-bar";
import { useProgress } from "./progress-provider";

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { stats, ready } = useProgress();

  return (
    <nav aria-label="Course modules" className="flex h-full flex-col">
      <div className="border-b border-line px-4 py-4">
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-medium uppercase tracking-wider text-zinc-400">Course progress</span>
          <span className="font-mono text-sm text-accent">{ready ? `${stats.overallPct}%` : "–"}</span>
        </div>
        <ProgressBar value={stats.overallPct} label="Overall course completion" className="mt-2" />
        <p className="mt-2 text-xs text-zinc-500">
          {stats.modulesCompleted}/{stats.modulesTotal} modules · {stats.mastered}/{stats.interviewTotal} questions mastered
        </p>
      </div>

      <Suspense fallback={<ModuleList pathname={null} onNavigate={onNavigate} />}>
        <ModuleListWithPath onNavigate={onNavigate} />
      </Suspense>

      <div className="border-t border-line p-3">
        <Link
          href="/interview"
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-lg border border-java/30 bg-java/[0.07] px-3 py-2.5 text-sm text-amber-100 transition hover:border-java/60 focus-visible:outline-2 focus-visible:outline-java"
        >
          <MessagesSquare aria-hidden className="size-4 text-java" />
          <span className="flex-1">
            <span className="block font-medium">Interview Prep Hub</span>
            <span className="text-xs text-amber-200/60">{stats.interviewTotal} questions · mock mode</span>
          </span>
        </Link>
      </div>
    </nav>
  );
}

function ModuleListWithPath({ onNavigate }: { onNavigate?: () => void }) {
  return <ModuleList pathname={usePathname()} onNavigate={onNavigate} />;
}

function ModuleList({ pathname, onNavigate }: { pathname: string | null; onNavigate?: () => void }) {
  const { modules, moduleProgress, progress } = useProgress();
  return (
    <ol className="flex-1 space-y-0.5 overflow-y-auto p-2">
      {modules.map((m) => {
        const href = `/modules/${m.slug}`;
        const active = pathname === href;
        const done = progress.completedModuleIds.includes(m.id);
        const pct = moduleProgress(m.id) * 100;
        return (
          <li key={m.id}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={`group flex gap-3 rounded-lg px-2.5 py-2 text-sm transition focus-visible:outline-2 focus-visible:outline-accent ${
                active ? "bg-accent/10 text-white" : "text-zinc-300 hover:bg-white/[0.04] hover:text-white"
              }`}
            >
              <span
                className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] ${
                  done ? "border-accent bg-accent/15 text-accent" : active ? "border-accent/60 text-accent" : "border-zinc-700 text-zinc-500"
                }`}
              >
                {done ? <CheckCircle2 aria-label="Completed" className="size-3.5" /> : m.orderIndex}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block leading-snug">{m.title}</span>
                <ProgressBar value={pct} label={`${m.title} progress`} className="mt-1.5 h-1 opacity-80" />
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

export function Sidebar() {
  return (
    <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-72 shrink-0 border-r border-line bg-panel/60 lg:block">
      <SidebarContent />
    </aside>
  );
}
