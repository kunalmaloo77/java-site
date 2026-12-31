"use client";

import { CheckCircle2, PlusCircle, RotateCcw, Trophy, XCircle } from "lucide-react";
import type { QuizQuestion } from "@/lib/types";
import { openAddQuestion } from "../add-question-modal";
import { CodeBlock } from "../code-block";
import { Markdown } from "../markdown";
import { useProgress } from "../progress-provider";

export function Quiz({ questions, moduleId }: { questions: QuizQuestion[]; moduleId: number }) {
  const { progress, recordQuiz, resetQuiz } = useProgress();
  const answered = questions.filter((q) => progress.quizScores[q.id]);
  const correct = answered.filter((q) => progress.quizScores[q.id]?.correct).length;
  const finished = questions.length > 0 && answered.length === questions.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-sm">
        <Trophy aria-hidden className="size-4 text-java" />
        <span role="status" className="text-zinc-300">
          {answered.length === 0
            ? `${questions.length} scenario questions. Answers are checked instantly and saved to your progress.`
            : `Score: ${correct}/${answered.length} correct · ${answered.length}/${questions.length} answered`}
        </span>
        <div className="ml-auto flex gap-2">
          {answered.length > 0 && (
            <button
              type="button"
              onClick={() => resetQuiz(questions.map((q) => q.id))}
              className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs text-zinc-300 hover:border-zinc-500"
            >
              <RotateCcw aria-hidden className="size-3.5" /> Retake
            </button>
          )}
          <button
            type="button"
            onClick={() => openAddQuestion({ kind: "quiz", moduleId })}
            className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs text-zinc-300 hover:border-zinc-500"
          >
            <PlusCircle aria-hidden className="size-3.5" /> Add quiz question
          </button>
        </div>
      </div>

      {finished && (
        <p className="rounded-xl border border-accent/30 bg-accent/[0.06] px-4 py-3 text-sm text-emerald-100">
          {correct === questions.length
            ? "Perfect score. You can explain this module under pressure."
            : correct / questions.length >= 0.6
              ? "Solid. Re-read the explanations for the ones you missed, then retake."
              : "Worth another pass through the lesson before retaking."}
        </p>
      )}

      <ol className="space-y-4">
        {questions.map((q, qi) => {
          const attempt = progress.quizScores[q.id];
          const name = `quiz-${q.id}`;
          return (
            <li key={q.id} className="rounded-xl border border-line bg-panel p-3.5 sm:p-5">
              <fieldset disabled={Boolean(attempt)} className="min-w-0">
                <legend className="mb-3 flex w-full gap-2 text-pretty font-medium leading-snug text-white">
                  <span className="font-mono text-zinc-500">{qi + 1}.</span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{q.questionText}</span>
                  {q.isCustom && <span className="ml-auto h-fit rounded-full bg-sky-500/10 px-2 py-0.5 text-xs text-sky-300">Custom</span>}
                </legend>
                {q.codeSnippet && <CodeBlock code={q.codeSnippet} className="mb-3" />}
                <div className="space-y-2">
                  {q.options.map((opt, i) => {
                    const isCorrect = i === q.correctOptionIndex;
                    const chosen = attempt?.selected === i;
                    const state = !attempt ? "idle" : isCorrect ? "correct" : chosen ? "wrong" : "dim";
                    return (
                      <label
                        key={i}
                        className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ${
                          state === "idle"
                            ? "cursor-pointer border-line bg-surface hover:border-zinc-500"
                            : state === "correct"
                              ? "border-accent/60 bg-accent/10 text-emerald-50"
                              : state === "wrong"
                                ? "border-red-500/60 bg-red-500/10 text-red-50"
                                : "border-line bg-surface opacity-60"
                        }`}
                      >
                        <input
                          type="radio"
                          name={name}
                          checked={chosen}
                          onChange={() => recordQuiz(q.id, i, isCorrect)}
                          className="mt-0.5 size-4 shrink-0 accent-emerald-400"
                        />
                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{opt}</span>
                        {state === "correct" && <CheckCircle2 aria-label="Correct answer" className="size-4 shrink-0 text-accent" />}
                        {state === "wrong" && <XCircle aria-label="Your answer, incorrect" className="size-4 shrink-0 text-red-400" />}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <div role="status">
                {attempt && (
                  <div
                    className={`mt-3 rounded-lg border p-3 text-sm ${
                      attempt.correct ? "border-accent/25 bg-accent/[0.04]" : "border-red-500/25 bg-red-500/[0.04]"
                    }`}
                  >
                    <p className={`mb-1 font-semibold ${attempt.correct ? "text-accent" : "text-red-300"}`}>
                      {attempt.correct ? "Correct." : "Not quite."}
                    </p>
                    <Markdown className="text-sm">{q.explanation}</Markdown>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
