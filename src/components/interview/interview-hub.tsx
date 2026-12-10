"use client";

import { Award, Flag, ListChecks, PlusCircle, Search, Timer, X } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { CATEGORIES } from "@/content/types";
import type { QuestionStatus } from "@/db/schema";
import type { InterviewQuestionWithModule } from "@/lib/types";
import { openAddQuestion } from "../add-question-modal";
import { useProgress } from "../progress-provider";
import { MockInterview } from "./mock-interview";
import { QuestionCard } from "./question-card";

const DIFFS = ["EASY", "MEDIUM", "HARD"] as const;
const STATUSES: QuestionStatus[] = ["UNREVIEWED", "NEEDS_REVISION", "MASTERED"];
const STATUS_LABEL: Record<QuestionStatus, string> = {
  UNREVIEWED: "Unreviewed",
  NEEDS_REVISION: "Needs revision",
  MASTERED: "Mastered",
};

const noopSubscribe = () => () => {};

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-accent ${
        pressed ? "border-accent/60 bg-accent/15 text-emerald-100" : "border-line bg-surface text-zinc-400 hover:border-zinc-500 hover:text-zinc-200"
      }`}
    >
      {children}
    </button>
  );
}

export function InterviewHub({ questions }: { questions: InterviewQuestionWithModule[] }) {
  const { progress, stats } = useProgress();
  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<Set<QuestionStatus>>(new Set());
  // /interview?mock=1 opens straight into mock mode. Read on the client (server snapshot = false)
  // so the page itself stays fully static; the user's own toggle overrides it.
  const mockFromUrl = useSyncExternalStore(
    noopSubscribe,
    () => new URLSearchParams(window.location.search).get("mock") === "1",
    () => false,
  );
  const [mockOverride, setMockOverride] = useState<boolean | null>(null);
  const mock = mockOverride ?? mockFromUrl;
  const setMock = (v: boolean | ((m: boolean) => boolean)) =>
    setMockOverride(typeof v === "function" ? v(mock) : v);

  const toggle = <T,>(set: Set<T>, v: T) => {
    const next = new Set(set);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    return next;
  };

  const statusOf = (id: number): QuestionStatus => progress.questionStatuses[id] ?? "UNREVIEWED";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return questions.filter(
      (x) =>
        (difficulty.size === 0 || difficulty.has(x.difficulty)) &&
        (category.size === 0 || category.has(x.category)) &&
        (status.size === 0 || status.has(progress.questionStatuses[x.id] ?? "UNREVIEWED")) &&
        (!q || `${x.question} ${x.elevatorPitch} ${x.category} ${x.moduleTitle}`.toLowerCase().includes(q)),
    );
  }, [questions, query, difficulty, category, status, progress.questionStatuses]);

  const counts = useMemo(() => {
    const c: Record<QuestionStatus, number> = { UNREVIEWED: 0, NEEDS_REVISION: 0, MASTERED: 0 };
    for (const q of questions) c[statusOf(q.id)]++;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questions, progress.questionStatuses]);

  const hasFilters = query || difficulty.size || category.size || status.size;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs uppercase tracking-widest text-java">Backend SDE interview prep</p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl tracking-tight text-white">Interview Prep Hub</h1>
          <p className="mt-2 max-w-2xl text-pretty text-zinc-400">
            {questions.length} questions built around defending your movie booking system: seat locking, transactions,
            idempotency, JPA, Spring internals and system design. Reveal the model answer, then rate yourself honestly.
          </p>
        </div>
        <button
          type="button"
          aria-pressed={mock}
          onClick={() => setMock((m) => !m)}
          className={`inline-flex w-full items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-java sm:w-auto ${
            mock ? "border-java bg-java text-zinc-950" : "border-java/50 bg-java/10 text-amber-100 hover:bg-java/20"
          }`}
        >
          <Timer aria-hidden className="size-4" />
          {mock ? "Exit mock interview" : "Start 15-Minute Mock Interview"}
        </button>
      </header>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: "Mastered", value: `${stats.mastered}/${questions.length}`, icon: Award, cls: "text-accent" },
          { label: "Needs revision", value: counts.NEEDS_REVISION, icon: Flag, cls: "text-amber-300" },
          { label: "Unreviewed", value: counts.UNREVIEWED, icon: ListChecks, cls: "text-zinc-300" },
        ].map((t) => (
          <div key={t.label} className="flex flex-col gap-1 rounded-xl border border-line bg-panel px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3">
            <t.icon aria-hidden className={`size-5 ${t.cls}`} />
            <div>
              <p className={`font-mono text-lg font-semibold ${t.cls}`}>{t.value}</p>
              <p className="text-xs text-zinc-500">{t.label}</p>
            </div>
          </div>
        ))}
      </div>

      {mock ? (
        <MockInterview onExit={() => setMock(false)} />
      ) : (
        <>
          <section aria-label="Filter questions" className="space-y-3 rounded-xl border border-line bg-panel p-3 sm:p-4">
            <div className="flex flex-wrap gap-2">
              <label className="relative min-w-0 basis-full sm:min-w-60 sm:flex-1 sm:basis-auto">
                <span className="sr-only">Search questions</span>
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search: idempotency, @Transactional, N+1, HashMap…"
                  className="w-full rounded-md border border-line bg-surface py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-accent/60 focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={() => openAddQuestion({ kind: "interview" })}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm text-zinc-300 hover:border-zinc-500 sm:w-auto"
              >
                <PlusCircle aria-hidden className="size-4" /> Add question
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <div role="group" aria-label="Difficulty" className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-zinc-500">Difficulty</span>
                {DIFFS.map((d) => (
                  <Chip key={d} pressed={difficulty.has(d)} onClick={() => setDifficulty(toggle(difficulty, d))}>
                    {d[0] + d.slice(1).toLowerCase()}
                  </Chip>
                ))}
              </div>
              <div role="group" aria-label="Status" className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-zinc-500">Status</span>
                {STATUSES.map((s) => (
                  <Chip key={s} pressed={status.has(s)} onClick={() => setStatus(toggle(status, s))}>
                    {STATUS_LABEL[s]} <span className="font-mono opacity-60">{counts[s]}</span>
                  </Chip>
                ))}
              </div>
            </div>
            <div role="group" aria-label="Category" className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs text-zinc-500">Category</span>
              {CATEGORIES.map((c) => (
                <Chip key={c} pressed={category.has(c)} onClick={() => setCategory(toggle(category, c))}>
                  {c} <span className="font-mono opacity-60">{questions.filter((q) => q.category === c).length}</span>
                </Chip>
              ))}
            </div>
          </section>

          <div className="flex items-center justify-between text-sm">
            <p role="status" className="text-zinc-400">
              Showing <span className="font-mono text-zinc-200">{filtered.length}</span> of {questions.length} questions
            </p>
            {hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setDifficulty(new Set());
                  setCategory(new Set());
                  setStatus(new Set());
                }}
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white"
              >
                <X aria-hidden className="size-3.5" /> Clear filters
              </button>
            ) : null}
          </div>

          <div className="space-y-4">
            {filtered.map((q) => (
              <QuestionCard key={q.id} q={q} index={questions.indexOf(q) + 1} />
            ))}
            {filtered.length === 0 && (
              <p className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-sm text-zinc-500">
                No questions match these filters.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
