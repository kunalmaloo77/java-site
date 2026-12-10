"use client";

import { CheckCircle2, CircleDashed, Clock, Eye, Loader2, Play, RotateCcw, Save, SkipForward, Square, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CATEGORIES } from "@/content/types";
import type { QuestionStatus } from "@/db/schema";
import type { InterviewQuestionWithModule } from "@/lib/types";
import { useProgress } from "../progress-provider";
import { DIFFICULTY_STYLE, ModelAnswer } from "./question-card";

const DURATION_MS = 15 * 60 * 1000;
const COUNT = 5;

type Rating = "NAILED" | "PARTIAL" | "MISSED" | "SKIPPED";
type Phase = "setup" | "loading" | "running" | "summary";

const RATING_UI: Record<Rating, { label: string; cls: string; score: number }> = {
  NAILED: { label: "Nailed it", cls: "text-accent", score: 1 },
  PARTIAL: { label: "Partially", cls: "text-amber-300", score: 0.5 },
  MISSED: { label: "Missed it", cls: "text-red-300", score: 0 },
  SKIPPED: { label: "Not answered", cls: "text-zinc-500", score: 0 },
};

function fmt(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function MockInterview({ onExit }: { onExit: () => void }) {
  const { setQuestionStatuses } = useProgress();
  const [phase, setPhase] = useState<Phase>("setup");
  const [category, setCategory] = useState<string>("");
  const [questions, setQuestions] = useState<InterviewQuestionWithModule[]>([]);
  const [current, setCurrent] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [ratings, setRatings] = useState<Record<number, Rating>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(0);
  const [finishedAt, setFinishedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const announced = useRef(new Set<number>());

  const finish = useCallback(() => {
    setFinishedAt(Date.now());
    setPhase("summary");
  }, []);

  // Countdown (wall-clock based, so background-tab throttling can't drift it).
  useEffect(() => {
    if (phase !== "running") return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const left = endsAt - t;
      for (const mark of [5, 1]) {
        if (left <= mark * 60_000 && !announced.current.has(mark)) {
          announced.current.add(mark);
          setAnnouncement(`${mark} minute${mark > 1 ? "s" : ""} remaining`);
        }
      }
      if (left <= 0) {
        setAnnouncement("Time is up");
        finish();
      }
    }, 250);
    return () => clearInterval(id);
  }, [phase, endsAt, finish]);

  async function start() {
    setPhase("loading");
    setError(null);
    try {
      const res = await fetch(`/api/mock-interview?count=${COUNT}${category ? `&category=${encodeURIComponent(category)}` : ""}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error();
      const data: { questions: InterviewQuestionWithModule[] } = await res.json();
      if (data.questions.length === 0) throw new Error("empty");
      const t = Date.now();
      setQuestions(data.questions);
      setRatings({});
      setNotes({});
      setCurrent(0);
      setRevealed(false);
      setSaved(false);
      announced.current = new Set();
      setEndsAt(t + DURATION_MS);
      setNow(t);
      setPhase("running");
    } catch {
      setError("Couldn't load questions. Check your connection and try again.");
      setPhase("setup");
    }
  }

  function rate(r: Rating) {
    const q = questions[current];
    setRatings((prev) => ({ ...prev, [q.id]: r }));
    setRevealed(false);
    if (current + 1 >= questions.length) finish();
    else setCurrent(current + 1);
  }

  // ── Setup ──
  if (phase === "setup" || phase === "loading") {
    return (
      <section aria-labelledby="mock-setup" className="rounded-xl border border-java/30 bg-gradient-to-br from-java/[0.08] to-transparent p-4 sm:p-6">
        <h2 id="mock-setup" className="flex items-center gap-2 text-xl font-semibold text-white">
          <Clock aria-hidden className="size-5 text-java" /> 15-minute mock interview
        </h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-zinc-300">
          <li>{COUNT} random questions pulled from Neon, spread across different modules.</li>
          <li>Answers stay hidden. Say your answer out loud (or jot notes), then reveal and rate yourself.</li>
          <li>About 3 minutes per question. When the timer hits zero you get a readiness summary.</li>
        </ul>
        <div className="mt-5 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="mock-cat" className="mb-1 block text-xs font-medium text-zinc-400">
              Focus area
            </label>
            <select
              id="mock-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-zinc-100"
            >
              <option value="">All categories (recommended)</option>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={start}
            disabled={phase === "loading"}
            className="inline-flex items-center gap-2 rounded-md bg-java px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-300 disabled:opacity-70"
          >
            {phase === "loading" ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Play aria-hidden className="size-4" />}
            Start the clock
          </button>
          <button type="button" onClick={onExit} className="px-3 py-2 text-sm text-zinc-400 hover:text-white">
            Back to question bank
          </button>
        </div>
        <p role="status" className="mt-3 min-h-5 text-sm text-red-300">
          {error}
        </p>
      </section>
    );
  }

  const remaining = endsAt - now;

  // ── Summary ──
  if (phase === "summary") {
    const all = questions.map((q) => ({ q, rating: ratings[q.id] ?? "SKIPPED" }));
    const score = Math.round((all.reduce((s, x) => s + RATING_UI[x.rating].score, 0) / all.length) * 100);
    const used = Math.min(DURATION_MS, Math.max(0, finishedAt - (endsAt - DURATION_MS)));
    const weak = [...new Set(all.filter((x) => x.rating !== "NAILED").map((x) => x.q.category))];
    const verdict =
      score >= 80
        ? { title: "Interview-ready", text: "You explained most answers end to end. Keep these warm with spaced review.", cls: "text-accent" }
        : score >= 50
          ? { title: "Almost there", text: "Good foundations. Tighten the weak areas below and run another mock tomorrow.", cls: "text-amber-300" }
          : { title: "Needs more practice", text: "Revisit the module concept tabs for these topics, then retry. Each mock gets easier.", cls: "text-red-300" };

    const applyToProgress = () => {
      const updates: Record<number, QuestionStatus> = {};
      for (const { q, rating } of all) updates[q.id] = rating === "NAILED" ? "MASTERED" : "NEEDS_REVISION";
      setQuestionStatuses(updates);
      setSaved(true);
    };

    return (
      <section aria-labelledby="mock-summary" className="space-y-5">
        <div className="rounded-xl border border-line bg-panel p-4 sm:p-6">
          <p className="text-xs uppercase tracking-widest text-zinc-500">Readiness summary</p>
          <div className="mt-2 flex flex-wrap items-end gap-6">
            <div>
              <h2 id="mock-summary" className={`text-2xl font-bold ${verdict.cls}`}>{verdict.title}</h2>
              <p className="mt-1 max-w-xl text-sm text-zinc-400">{verdict.text}</p>
            </div>
            <div className="flex gap-6 sm:ml-auto sm:text-right">
              <div>
                <p className={`font-mono text-4xl font-bold ${verdict.cls}`}>{score}%</p>
                <p className="text-xs text-zinc-500">readiness score</p>
              </div>
              <div>
                <p className="font-mono text-4xl font-bold text-zinc-200">{fmt(used)}</p>
                <p className="text-xs text-zinc-500">time used of 15:00</p>
              </div>
            </div>
          </div>
          {weak.length > 0 && (
            <p className="mt-4 text-sm text-zinc-300">
              <span className="text-zinc-500">Focus next on:</span>{" "}
              {weak.map((c) => (
                <span key={c} className="mr-1.5 inline-block rounded-full border border-java/30 bg-java/10 px-2 py-0.5 text-xs text-amber-200">{c}</span>
              ))}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={applyToProgress}
              disabled={saved}
              className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-300 disabled:opacity-70"
            >
              <Save aria-hidden className="size-4" />
              {saved ? "Saved to your progress" : "Save ratings (nailed → mastered, others → revision)"}
            </button>
            <button type="button" onClick={() => setPhase("setup")} className="inline-flex items-center gap-2 rounded-md border border-line px-4 py-2 text-sm text-zinc-200 hover:border-zinc-500">
              <RotateCcw aria-hidden className="size-4" /> New mock interview
            </button>
            <button type="button" onClick={onExit} className="px-3 py-2 text-sm text-zinc-400 hover:text-white">
              Back to question bank
            </button>
          </div>
        </div>

        <ol className="space-y-3">
          {all.map(({ q, rating }, i) => (
            <li key={q.id} className="rounded-xl border border-line bg-panel">
              <details>
                <summary className="flex cursor-pointer list-none items-start gap-3 p-4 [&::-webkit-details-marker]:hidden">
                  <span className="font-mono text-zinc-500">{i + 1}.</span>
                  <span className="flex-1">
                    <span className="block font-medium text-zinc-100">{q.question}</span>
                    <span className="mt-1 block text-xs text-zinc-500">
                      {q.category} · {q.difficulty.toLowerCase()} · tap to review the model answer
                    </span>
                  </span>
                  <span className={`shrink-0 text-sm font-medium ${RATING_UI[rating].cls}`}>{RATING_UI[rating].label}</span>
                </summary>
                {notes[q.id] && (
                  <div className="mx-4 mb-3 rounded-lg border border-line bg-surface p-3 text-sm text-zinc-300">
                    <p className="mb-1 text-xs font-medium text-zinc-500">Your notes</p>
                    <p className="whitespace-pre-wrap">{notes[q.id]}</p>
                  </div>
                )}
                <div className="border-t border-line">
                  <ModelAnswer q={q} />
                </div>
              </details>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  // ── Running ──
  const q = questions[current];
  const low = remaining < 60_000;
  return (
    <section aria-label="Mock interview in progress" className="space-y-4">
      <div className="sticky top-14 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-panel/95 px-3 py-2.5 backdrop-blur sm:px-4 sm:py-3">
        <div role="timer" aria-label="Time remaining" className={`flex items-center gap-2 font-mono text-xl font-bold tabular-nums sm:text-2xl ${low ? "text-red-400" : remaining < 300_000 ? "text-amber-300" : "text-white"}`}>
          <Clock aria-hidden className="size-5" />
          {fmt(remaining)}
        </div>
        <span role="status" className="sr-only">{announcement}</span>
        <ol aria-label="Questions" className="flex gap-1.5">
          {questions.map((x, i) => {
            const r = ratings[x.id];
            return (
              <li key={x.id} aria-current={i === current ? "step" : undefined}>
                <span className="sr-only">Question {i + 1}: {r ? RATING_UI[r].label : i === current ? "current" : "upcoming"}</span>
                {r === "NAILED" ? (
                  <CheckCircle2 aria-hidden className="size-5 text-accent" />
                ) : r === "MISSED" || r === "SKIPPED" ? (
                  <XCircle aria-hidden className="size-5 text-red-400" />
                ) : r === "PARTIAL" ? (
                  <CheckCircle2 aria-hidden className="size-5 text-amber-300" />
                ) : (
                  <CircleDashed aria-hidden className={`size-5 ${i === current ? "text-java" : "text-zinc-600"}`} />
                )}
              </li>
            );
          })}
        </ol>
        <div className="order-last h-1.5 basis-full overflow-hidden rounded-full bg-zinc-800 sm:order-none sm:basis-auto sm:min-w-24 sm:flex-1" aria-hidden>
          <div className={`h-full ${low ? "bg-red-400" : "bg-java"} transition-[width] duration-300`} style={{ width: `${(remaining / DURATION_MS) * 100}%` }} />
        </div>
        <button type="button" onClick={finish} className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm text-zinc-300 hover:border-red-400/60 hover:text-red-200">
          <Square aria-hidden className="size-3.5" /> End now
        </button>
      </div>

      <article className="rounded-xl border border-line bg-panel">
        <div className="p-4 sm:p-6">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono text-zinc-500">Question {current + 1} of {questions.length}</span>
            <span className={`rounded-full border px-2 py-0.5 font-medium ${DIFFICULTY_STYLE[q.difficulty]}`}>{q.difficulty.toLowerCase()}</span>
            <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-zinc-300">{q.category}</span>
          </div>
          <h2 className="mt-3 text-pretty text-lg font-semibold sm:text-xl leading-snug text-white">{q.question}</h2>

          <label htmlFor={`notes-${q.id}`} className="mt-5 block text-xs font-medium text-zinc-400">
            Your answer notes (private; answer out loud as you would in the interview)
          </label>
          <textarea
            id={`notes-${q.id}`}
            key={q.id}
            rows={5}
            value={notes[q.id] ?? ""}
            onChange={(e) => setNotes({ ...notes, [q.id]: e.target.value })}
            placeholder="Key points: atomic conditional UPDATE, Redis SET NX PX, unique constraint…"
            className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-java/60 focus:outline-none"
          />

          <div className="mt-4 flex flex-wrap gap-2">
            {!revealed ? (
              <>
                <button type="button" onClick={() => setRevealed(true)} className="inline-flex items-center gap-2 rounded-md bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/15">
                  <Eye aria-hidden className="size-4" /> Reveal model answer & rate
                </button>
                <button type="button" onClick={() => rate("SKIPPED")} className="inline-flex items-center gap-2 rounded-md border border-line px-4 py-2 text-sm text-zinc-400 hover:text-zinc-200">
                  <SkipForward aria-hidden className="size-4" /> Skip
                </button>
              </>
            ) : (
              <div role="group" aria-label="Rate your answer" className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-zinc-400">How did you do?</span>
                <button type="button" onClick={() => rate("NAILED")} className="rounded-md border border-accent/50 bg-accent/10 px-3 py-1.5 text-sm text-emerald-200 hover:bg-accent/20">Nailed it</button>
                <button type="button" onClick={() => rate("PARTIAL")} className="rounded-md border border-java/50 bg-java/10 px-3 py-1.5 text-sm text-amber-200 hover:bg-java/20">Partially</button>
                <button type="button" onClick={() => rate("MISSED")} className="rounded-md border border-red-500/50 bg-red-500/10 px-3 py-1.5 text-sm text-red-200 hover:bg-red-500/20">Missed it</button>
              </div>
            )}
          </div>
        </div>
        {revealed && (
          <div className="border-t border-line">
            <ModelAnswer q={q} />
          </div>
        )}
      </article>
    </section>
  );
}
