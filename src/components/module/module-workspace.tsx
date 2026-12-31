"use client";

import { ArrowLeft, ArrowRight, BookOpenText, CheckCircle2, Circle, Library, PlusCircle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { lessonSections, sectionAnchor, type LessonSectionId } from "@/lib/lesson";
import { sectionKey, subtopicKey } from "@/lib/subtopics";
import type { ModuleDetail, ModuleSummary } from "@/lib/types";
import { openAddQuestion } from "../add-question-modal";
import { CodeBlock } from "../code-block";
import { QuestionCard } from "../interview/question-card";
import { Markdown } from "../markdown";
import { ProgressBar } from "../progress-bar";
import { useProgress } from "../progress-provider";
import { Tabs } from "../tabs";
import { Exercise } from "./exercise";
import { LessonNav } from "./lesson-nav";
import { Quiz } from "./quiz";
import { Resources } from "./resources";

export function ModuleWorkspace({ module: m, prev, next }: { module: ModuleDetail; prev?: ModuleSummary; next?: ModuleSummary }) {
  const { progress, toggleModule, toggleSubtopic, moduleProgress } = useProgress();
  const done = progress.completedModuleIds.includes(m.id);
  const isTicked = (key: string) => progress.completedSubtopics.includes(key);
  const mechanics = m.subtopics.filter((s) => s.section === "mechanics");
  const mechanicsDone = mechanics.filter((s) => isTicked(s.key)).length;
  const sections = lessonSections(m.lesson);
  const doneSections = new Set(
    sections
      .filter((s) => m.subtopics.filter((t) => t.section === s.id).every((t) => isTicked(t.key)))
      .map((s) => s.id),
  );

  const interview = (
    <div className="space-y-4">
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

  const content: Record<LessonSectionId, ReactNode> = {
    problem: m.lesson && <Markdown>{m.lesson.problem}</Markdown>,
    naive: m.lesson && <Markdown>{m.lesson.naive}</Markdown>,
    failure: m.lesson && <Markdown>{m.lesson.failure}</Markdown>,
    mechanics: (
      <Markdown
        renderH2={(title) => {
          const key = subtopicKey(m.id, title);
          const checked = isTicked(key);
          return (
            <h3 id={key.split(":")[1]} className="!mt-8 border-b border-line pb-2 text-[1.05rem]">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleSubtopic(key)}
                  className="size-4 shrink-0 cursor-pointer accent-emerald-400"
                />
                <span className={checked ? "text-accent" : undefined}>{title}</span>
              </label>
            </h3>
          );
        }}
      >
        {m.conceptMarkdown}
      </Markdown>
    ),
    improved: (
      <div className="space-y-5">
        {m.lesson && <Markdown>{m.lesson.improved}</Markdown>}
        <CodeBlock code={m.javaCodeSnippet} lang="java" fileName={m.fileName} maxHeight="calc(100dvh - 12rem)" />
      </div>
    ),
    tradeoffs: m.lesson && <Markdown>{m.lesson.tradeoffs}</Markdown>,
    exercise: (
      <div className="space-y-8">
        <div>
          <h3 className="mb-3 font-semibold text-white">Warm-up: check your understanding</h3>
          <Quiz questions={m.quiz} moduleId={m.id} />
        </div>
        {m.lesson && (
          <div>
            <h3 className="mb-3 font-semibold text-white">Build it yourself</h3>
            <Exercise exercise={m.lesson.exercise} />
          </div>
        )}
      </div>
    ),
    interview,
  };

  const lesson = (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[14rem_minmax(0,1fr)] xl:gap-10">
      <LessonNav sections={sections} done={doneSections} />
      <div className="mx-auto w-full max-w-4xl space-y-12">
        {sections.map((s, i) => {
          const headingId = `${sectionAnchor(s.id)}-heading`;
          const key = sectionKey(m.id, s.id);
          return (
            <section
              key={s.id}
              id={sectionAnchor(s.id)}
              data-section={s.id}
              tabIndex={-1}
              aria-labelledby={headingId}
              className="scroll-mt-28 focus:outline-none xl:scroll-mt-20"
            >
              <header className="mb-5 flex items-start gap-3 border-b border-line pb-3">
                <span aria-hidden className="mt-0.5 font-mono text-lg text-java">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <h2 id={headingId} className="text-lg font-semibold text-white sm:text-xl">{s.title}</h2>
                  <p className="text-sm text-zinc-400">{s.question}</p>
                </div>
                {s.id === "mechanics" ? (
                  <span className="mt-1 shrink-0 text-xs text-zinc-500">
                    {mechanicsDone}/{mechanics.length} <span className="hidden sm:inline">sub-topics</span>
                  </span>
                ) : (
                  <label className="mt-0.5 flex shrink-0 cursor-pointer items-center gap-2 text-sm text-zinc-400 hover:text-zinc-200">
                    <input
                      type="checkbox"
                      checked={isTicked(key)}
                      onChange={() => toggleSubtopic(key)}
                      className="size-4 cursor-pointer accent-emerald-400"
                    />
                    Done<span className="sr-only">: {s.title}</span>
                  </label>
                )}
              </header>
              {content[s.id]}
            </section>
          );
        })}
      </div>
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
          <span className="text-xs text-zinc-500">
            {doneSections.size}/{sections.length} sections
          </span>
        </div>
      </header>

      <Tabs
        label="Module sections"
        tabs={[
          { id: "lesson", label: "Lesson", icon: BookOpenText, content: lesson },
          { id: "resources", label: "Resources", icon: Library, badge: m.resources.length, content: <Resources resources={m.resources} /> },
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
