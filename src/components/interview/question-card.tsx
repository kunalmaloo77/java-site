"use client";

import { AlertTriangle, BookOpen, CheckCircle2, ChevronDown, Code2, Flag, Loader2, RotateCcw, Trash2, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { QuestionStatus } from "@/db/schema";
import type { InterviewQuestion } from "@/lib/types";
import { CodeBlock } from "../code-block";
import { Markdown } from "../markdown";
import { useProgress } from "../progress-provider";

export const DIFFICULTY_STYLE: Record<string, string> = {
  EASY: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  MEDIUM: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  HARD: "border-red-500/30 bg-red-500/10 text-red-300",
};

export const STATUS_STYLE: Record<QuestionStatus, { label: string; cls: string }> = {
  UNREVIEWED: { label: "Unreviewed", cls: "text-zinc-500" },
  NEEDS_REVISION: { label: "Needs revision", cls: "text-amber-300" },
  MASTERED: { label: "Mastered", cls: "text-accent" },
};

type Props = {
  q: InterviewQuestion & { moduleTitle?: string; moduleSlug?: string };
  index?: number;
  /** Mock mode hides self-rating and always starts collapsed. */
  compact?: boolean;
};

export function QuestionCard({ q, index, compact }: Props) {
  const { progress, setQuestionStatus } = useProgress();
  const status: QuestionStatus = progress.questionStatuses[q.id] ?? "UNREVIEWED";
  const [open, setOpen] = useState(false);
  const answerId = `answer-${q.id}`;

  return (
    <article
      className={`rounded-xl border bg-panel transition ${
        status === "MASTERED" ? "border-accent/30" : status === "NEEDS_REVISION" ? "border-java/30" : "border-line"
      }`}
    >
      <div className="p-3.5 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {index !== undefined && <span className="font-mono text-zinc-600">#{index}</span>}
          <span className={`rounded-full border px-2 py-0.5 font-medium ${DIFFICULTY_STYLE[q.difficulty]}`}>
            {q.difficulty[0] + q.difficulty.slice(1).toLowerCase()}
          </span>
          <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-zinc-300">{q.category}</span>
          {q.moduleTitle && q.moduleSlug && (
            <Link href={`/modules/${q.moduleSlug}`} className="truncate text-zinc-500 hover:text-zinc-300 hover:underline">
              {q.moduleTitle}
            </Link>
          )}
          {q.isCustom && <span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-sky-300">Custom</span>}
          <span className={`ml-auto inline-flex items-center gap-1 ${STATUS_STYLE[status].cls}`}>
            {status === "MASTERED" && <CheckCircle2 aria-hidden className="size-3.5" />}
            {status === "NEEDS_REVISION" && <Flag aria-hidden className="size-3.5" />}
            {STATUS_STYLE[status].label}
          </span>
        </div>

        <h3 className="mt-3 text-pretty font-medium leading-snug text-white">{q.question}</h3>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={answerId}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-zinc-200 transition hover:border-zinc-500 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ChevronDown aria-hidden className={`size-4 transition ${open ? "rotate-180" : ""}`} />
            {open ? "Hide model answer" : "Reveal model answer"}
          </button>
          {!compact && (
            <>
              <button
                type="button"
                aria-pressed={status === "MASTERED"}
                onClick={() => setQuestionStatus(q.id, status === "MASTERED" ? "UNREVIEWED" : "MASTERED")}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm transition focus-visible:outline-2 focus-visible:outline-accent ${
                  status === "MASTERED"
                    ? "border-accent/60 bg-accent/15 text-emerald-200"
                    : "border-line text-zinc-300 hover:border-accent/50 hover:text-emerald-200"
                }`}
              >
                <CheckCircle2 aria-hidden className="size-4" /> Mark as mastered
              </button>
              <button
                type="button"
                aria-pressed={status === "NEEDS_REVISION"}
                onClick={() => setQuestionStatus(q.id, status === "NEEDS_REVISION" ? "UNREVIEWED" : "NEEDS_REVISION")}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm transition focus-visible:outline-2 focus-visible:outline-java ${
                  status === "NEEDS_REVISION"
                    ? "border-java/60 bg-java/15 text-amber-200"
                    : "border-line text-zinc-300 hover:border-java/50 hover:text-amber-200"
                }`}
              >
                <Flag aria-hidden className="size-4" /> Flag for revision
              </button>
              {status !== "UNREVIEWED" && (
                <button
                  type="button"
                  onClick={() => setQuestionStatus(q.id, "UNREVIEWED")}
                  aria-label="Reset status to unreviewed"
                  className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-white/5 hover:text-zinc-200"
                >
                  <RotateCcw aria-hidden className="size-4" />
                </button>
              )}
              {q.isCustom && <DeleteCustom id={q.id} />}
            </>
          )}
        </div>
      </div>

      <div id={answerId} hidden={!open} className="border-t border-line">
        {open && <ModelAnswer q={q} />}
      </div>
    </article>
  );
}

export function ModelAnswer({ q }: { q: InterviewQuestion }) {
  return (
    <div className="space-y-5 p-3.5 sm:p-5">
      <section>
        <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-accent">
          <Zap aria-hidden className="size-3.5" /> 30-second elevator pitch
        </h4>
        <p className="rounded-lg border border-accent/20 bg-accent/[0.05] p-3 text-[15px] leading-relaxed text-zinc-100">
          {q.elevatorPitch}
        </p>
      </section>
      <section>
        <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
          <BookOpen aria-hidden className="size-3.5" /> Deep technical explanation
        </h4>
        <Markdown>{q.deepExplanation}</Markdown>
      </section>
      {q.codeSnippet && (
        <section>
          <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-fuchsia-300">
            <Code2 aria-hidden className="size-3.5" /> Code
          </h4>
          <CodeBlock code={q.codeSnippet} />
        </section>
      )}
      <section className="rounded-lg border border-red-500/25 bg-red-500/[0.05] p-3">
        <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-red-300">
          <AlertTriangle aria-hidden className="size-3.5" /> Common follow-up trap
        </h4>
        <p className="text-sm leading-relaxed text-zinc-200">{q.followupTrap}</p>
      </section>
    </div>
  );
}

function DeleteCustom({ id }: { id: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      aria-label="Delete this custom question"
      onClick={async () => {
        if (!confirm("Delete this custom question from Neon?")) return;
        setBusy(true);
        const pin = localStorage.getItem("cinebook:adminPin");
        const res = await fetch(`/api/questions?kind=interview&id=${id}`, {
          method: "DELETE",
          headers: pin ? { "x-admin-pin": pin } : {},
        });
        setBusy(false);
        if (res.ok) router.refresh();
        else alert((await res.json().catch(() => ({}))).error ?? "Delete failed");
      }}
      className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-red-500/10 hover:text-red-300"
    >
      {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Trash2 aria-hidden className="size-4" />}
    </button>
  );
}
