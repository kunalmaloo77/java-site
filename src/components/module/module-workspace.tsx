"use client";

import { ArrowLeft, ArrowRight, BookOpenText, CheckCircle2, Circle, CircleHelp, Library, MessagesSquare, PlusCircle } from "lucide-react";
import Link from "next/link";
import { subtopicKey } from "@/lib/subtopics";
import type { ModuleDetail, ModuleSummary } from "@/lib/types";
import { openAddQuestion } from "../add-question-modal";
import { CodeBlock } from "../code-block";
import { QuestionCard } from "../interview/question-card";
import { Markdown } from "../markdown";
import { ProgressBar } from "../progress-bar";
import { useProgress } from "../progress-provider";
import { Tabs } from "../tabs";
import { Quiz } from "./quiz";
import { Resources } from "./resources";

export function ModuleWorkspace({ module: m, prev, next }: { module: ModuleDetail; prev?: ModuleSummary; next?: ModuleSummary }) {
  const { progress, toggleModule, toggleSubtopic, moduleProgress } = useProgress();
  const done = progress.completedModuleIds.includes(m.id);
  const doneSubs = m.subtopics.filter((s) => progress.completedSubtopics.includes(s.key)).length;

  const concept = (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <Markdown
          renderH2={(title) => {
            const key = subtopicKey(m.id, title);
            const checked = progress.completedSubtopics.includes(key);
            return (
              <h2 id={key.split(":")[1]} className="!mt-8 flex items-center gap-2.5 border-b border-line pb-2">
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSubtopic(key)}
                    className="size-4 shrink-0 cursor-pointer accent-emerald-400"
                  />
                  <span className={checked ? "text-accent" : undefined}>{title}</span>
                </label>
              </h2>
            );
          }}
        >
          {m.conceptMarkdown}
        </Markdown>
      </div>
      <aside aria-label="Project code" className="min-w-0">
        <div className="xl:sticky xl:top-20">
          <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-zinc-500">
            <span className="size-2 rounded-full bg-java" /> Project code: CineBook
          </p>
          <CodeBlock code={m.javaCodeSnippet} lang="java" fileName={m.fileName} maxHeight="calc(100dvh - 9.5rem)" />
        </div>
      </aside>
    </div>
  );

  const interview = (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm text-zinc-400">
        <p>Interview questions anchored to this module. Rate yourself and the status syncs to your profile.</p>
        <div className="ml-auto flex gap-2">
          <Link href="/interview" className="rounded-md border border-line px-2.5 py-1 text-xs text-zinc-300 hover:border-zinc-500">
            Open full hub
          </Link>
          <button
            type="button"
            onClick={() => openAddQuestion({ kind: "interview", moduleId: m.id })}
            className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs text-zinc-300 hover:border-zinc-500"
          >
            <PlusCircle aria-hidden className="size-3.5" /> Add question
          </button>
        </div>
      </div>
      {m.interview.map((q, i) => (
        <QuestionCard key={q.id} q={q} index={i + 1} />
      ))}
    </div>
  );

  return (
    <div className="mx-auto max-w-[96rem] px-4 py-5 sm:px-6 sm:py-6">
      <header className="mb-6">
        <p className="font-mono text-xs text-zinc-500">
          Module {m.orderIndex} · {m.fileName}
        </p>
        <div className="mt-1 flex flex-wrap items-start gap-4">
          <h1 className="min-w-0 basis-full text-balance text-2xl font-bold sm:basis-0 sm:flex-1 tracking-tight text-white sm:text-3xl">{m.title}</h1>
          <button
            type="button"
            aria-pressed={done}
            onClick={() => toggleModule(m.id)}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-accent sm:w-auto ${
              done ? "border-accent/60 bg-accent/15 text-emerald-200" : "border-line text-zinc-300 hover:border-accent/50"
            }`}
          >
            {done ? <CheckCircle2 aria-hidden className="size-4" /> : <Circle aria-hidden className="size-4" />}
            {done ? "Module completed" : "Mark module complete"}
          </button>
        </div>
        <p className="mt-2 max-w-4xl text-pretty text-zinc-400">{m.summary}</p>

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-panel px-4 py-3">
          <div className="flex min-w-48 flex-1 items-center gap-3">
            <ProgressBar value={moduleProgress(m.id) * 100} label="Module progress" className="flex-1" />
            <span className="font-mono text-sm text-accent">{Math.round(moduleProgress(m.id) * 100)}%</span>
          </div>
          <nav aria-label="Sub-topics" className="-mx-1 flex w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin] sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0">
            {m.subtopics.map((s) => {
              const checked = progress.completedSubtopics.includes(s.key);
              return (
                <a
                  key={s.key}
                  href={`#${s.key.split(":")[1]}`}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs transition sm:py-0.5 ${
                    checked ? "border-accent/40 bg-accent/10 text-emerald-200" : "border-line text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {checked ? "✓ " : ""}
                  {s.title}
                </a>
              );
            })}
          </nav>
          <span className="text-xs text-zinc-500">
            {doneSubs}/{m.subtopics.length} sub-topics
          </span>
        </div>
      </header>

      <Tabs
        label="Module sections"
        tabs={[
          { id: "concept", label: "Concept & Project Code", shortLabel: "Concept & Code", icon: BookOpenText, content: concept },
          { id: "quiz", label: "Quiz", icon: CircleHelp, badge: m.quiz.length, content: <Quiz questions={m.quiz} moduleId={m.id} /> },
          { id: "resources", label: "Resources", icon: Library, badge: m.resources.length, content: <Resources resources={m.resources} /> },
          { id: "interview", label: "Interview Qs", shortLabel: "Interview", icon: MessagesSquare, badge: m.interview.length, content: interview },
        ]}
      />

      <nav aria-label="Module pagination" className="mt-12 grid gap-3 border-t border-line pt-6 sm:grid-cols-2">
        {prev ? (
          <Link href={`/modules/${prev.slug}`} className="group rounded-xl border border-line bg-panel p-4 hover:border-zinc-600">
            <span className="flex items-center gap-1 text-xs text-zinc-500"><ArrowLeft aria-hidden className="size-3.5" /> Previous</span>
            <span className="mt-1 block font-medium text-zinc-200 group-hover:text-white">{prev.title}</span>
          </Link>
        ) : <span />}
        {next ? (
          <Link href={`/modules/${next.slug}`} className="group rounded-xl border border-line bg-panel p-4 text-right hover:border-zinc-600">
            <span className="flex items-center justify-end gap-1 text-xs text-zinc-500">Next <ArrowRight aria-hidden className="size-3.5" /></span>
            <span className="mt-1 block font-medium text-zinc-200 group-hover:text-white">{next.title}</span>
          </Link>
        ) : (
          <Link href="/interview" className="group rounded-xl border border-java/40 bg-java/[0.06] p-4 text-right hover:border-java/70">
            <span className="flex items-center justify-end gap-1 text-xs text-amber-200/70">Up next <ArrowRight aria-hidden className="size-3.5" /></span>
            <span className="mt-1 block font-medium text-amber-100">Interview Prep Hub & mock interview</span>
          </Link>
        )}
      </nav>
    </div>
  );
}
