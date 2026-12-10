"use client";

import { Award, BookCheck, Gauge, Target } from "lucide-react";
import { ProgressBar } from "./progress-bar";
import { useProgress } from "./progress-provider";

export function StatsWidget() {
  const { stats, ready } = useProgress();
  const show = (v: string) => (ready ? v : "–");

  const tiles = [
    {
      label: "Overall completion",
      value: show(`${stats.overallPct}%`),
      sub: "Sub-topics & modules",
      icon: Gauge,
      bar: stats.overallPct,
      tone: "text-accent",
    },
    {
      label: "Modules completed",
      value: show(`${stats.modulesCompleted}/${stats.modulesTotal}`),
      sub: "Marked complete",
      icon: BookCheck,
      bar: stats.modulesTotal ? (stats.modulesCompleted / stats.modulesTotal) * 100 : 0,
      tone: "text-sky-300",
    },
    {
      label: "Quiz accuracy",
      value: show(stats.quizAccuracy === null ? "–" : `${stats.quizAccuracy}%`),
      sub: `${stats.quizCorrect}/${stats.quizAnswered} correct · ${stats.quizAnswered}/${stats.quizTotal} answered`,
      icon: Target,
      bar: stats.quizAccuracy ?? 0,
      tone: "text-fuchsia-300",
    },
    {
      label: "Interview Qs mastered",
      value: show(`${stats.mastered}/${stats.interviewTotal}`),
      sub: `${stats.needsRevision} flagged for revision`,
      icon: Award,
      bar: stats.interviewTotal ? (stats.mastered / stats.interviewTotal) * 100 : 0,
      tone: "text-amber-300",
    },
  ];

  return (
    <section aria-label="Your progress" className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="min-w-0 rounded-xl border border-line bg-panel p-3 sm:p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-zinc-400">{t.label}</p>
            <t.icon aria-hidden className={`size-4 ${t.tone}`} />
          </div>
          <p className={`mt-2 font-mono text-xl font-semibold sm:text-2xl ${t.tone}`}>{t.value}</p>
          <ProgressBar value={t.bar} label={t.label} className="mt-3" />
          <p className="mt-2 truncate text-[11px] text-zinc-500">{t.sub}</p>
        </div>
      ))}
    </section>
  );
}
