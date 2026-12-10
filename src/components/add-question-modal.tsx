"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type SubmitEvent } from "react";
import { CATEGORIES } from "@/content/types";
import { Modal } from "./modal";
import { useProgress } from "./progress-provider";

export type AddQuestionDetail = { moduleId?: number; kind?: "quiz" | "interview" };
export const ADD_QUESTION_EVENT = "cinebook:add-question";

export function openAddQuestion(detail: AddQuestionDetail = {}) {
  window.dispatchEvent(new CustomEvent<AddQuestionDetail>(ADD_QUESTION_EVENT, { detail }));
}

const PIN_STORAGE = "cinebook:adminPin";
const field =
  "w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-accent/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/30";
const labelCls = "mb-1 block text-xs font-medium text-zinc-400";

export function AddQuestionModal() {
  const router = useRouter();
  const { modules } = useProgress();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"interview" | "quiz">("interview");
  const [moduleId, setModuleId] = useState<number>(modules[0]?.id ?? 1);
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correct, setCorrect] = useState(0);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<AddQuestionDetail>).detail ?? {};
      if (d.kind) setKind(d.kind);
      if (d.moduleId) setModuleId(d.moduleId);
      setError(null);
      setSuccess(null);
      setPin(localStorage.getItem(PIN_STORAGE) ?? "");
      setOpen(true);
    };
    window.addEventListener(ADD_QUESTION_EVENT, onOpen);
    return () => window.removeEventListener(ADD_QUESTION_EVENT, onOpen);
  }, []);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const get = (k: string) => String(form.get(k) ?? "");
    const payload =
      kind === "interview"
        ? {
            kind,
            moduleId,
            difficulty: get("difficulty"),
            category: get("category"),
            question: get("question"),
            elevatorPitch: get("elevatorPitch"),
            deepExplanation: get("deepExplanation"),
            codeSnippet: get("codeSnippet"),
            followupTrap: get("followupTrap"),
          }
        : {
            kind,
            moduleId,
            questionText: get("questionText"),
            codeSnippet: get("codeSnippet"),
            options: options.map((o) => o.trim()).filter(Boolean),
            correctOptionIndex: correct,
            explanation: get("explanation"),
          };

    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(pin ? { "x-admin-pin": pin } : {}) },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(`${data.error}${Array.isArray(data.details) ? `: ${data.details.join(", ")}` : ""}`);
        return;
      }
      if (pin) localStorage.setItem(PIN_STORAGE, pin);
      setSuccess(`Saved to Neon as #${data.question.id}. Cache revalidated.`);
      (e.target as HTMLFormElement).reset();
      setOptions(["", "", "", ""]);
      setCorrect(0);
      router.refresh(); // pull the freshly revalidated server components
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="Add a custom question"
      description="Inserted straight into Neon Postgres; cached pages are revalidated so it shows up immediately."
      size="lg"
    >
      <form onSubmit={submit} className="space-y-4">
        <fieldset className="flex gap-1 rounded-lg border border-line bg-surface p-1 text-sm">
          <legend className="sr-only">Question type</legend>
          {(["interview", "quiz"] as const).map((k) => (
            <label
              key={k}
              className={`flex-1 cursor-pointer rounded-md px-3 py-1.5 text-center transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ${
                kind === k ? "bg-panel-2 text-white" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {k === "interview" ? "Interview question" : "Quiz question (MCQ)"}
            </label>
          ))}
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className={kind === "interview" ? "sm:col-span-1" : "sm:col-span-3"}>
            <label htmlFor="aq-module" className={labelCls}>Module</label>
            <select id="aq-module" value={moduleId} onChange={(e) => setModuleId(Number(e.target.value))} className={field}>
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.orderIndex}. {m.title}
                </option>
              ))}
            </select>
          </div>
          {kind === "interview" && (
            <>
              <div>
                <label htmlFor="aq-diff" className={labelCls}>Difficulty</label>
                <select id="aq-diff" name="difficulty" defaultValue="MEDIUM" className={field}>
                  <option value="EASY">Easy</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HARD">Hard</option>
                </select>
              </div>
              <div>
                <label htmlFor="aq-cat" className={labelCls}>Category</label>
                <select id="aq-cat" name="category" defaultValue="Spring Boot" className={field}>
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        {kind === "interview" ? (
          <>
            <div>
              <label htmlFor="aq-q" className={labelCls}>Question</label>
              <input id="aq-q" name="question" required minLength={10} maxLength={500} autoFocus className={field}
                placeholder="How would you stop bots from grabbing all the seats during a launch?" />
            </div>
            <div>
              <label htmlFor="aq-pitch" className={labelCls}>30-second elevator pitch</label>
              <textarea id="aq-pitch" name="elevatorPitch" required minLength={10} rows={3} className={field} />
            </div>
            <div>
              <label htmlFor="aq-deep" className={labelCls}>Deep explanation (Markdown supported)</label>
              <textarea id="aq-deep" name="deepExplanation" required minLength={10} rows={5} className={`${field} font-mono text-[13px]`} />
            </div>
            <div>
              <label htmlFor="aq-code" className={labelCls}>Code snippet (optional)</label>
              <textarea id="aq-code" name="codeSnippet" rows={4} className={`${field} font-mono text-[13px]`} spellCheck={false} />
            </div>
            <div>
              <label htmlFor="aq-trap" className={labelCls}>Common follow-up trap</label>
              <textarea id="aq-trap" name="followupTrap" required minLength={5} rows={2} className={field} />
            </div>
          </>
        ) : (
          <>
            <div>
              <label htmlFor="aq-qt" className={labelCls}>Question / scenario</label>
              <textarea id="aq-qt" name="questionText" required minLength={10} rows={2} autoFocus className={field} />
            </div>
            <div>
              <label htmlFor="aq-qcode" className={labelCls}>Code snippet (optional, for spot-the-bug / predict-the-output)</label>
              <textarea id="aq-qcode" name="codeSnippet" rows={4} className={`${field} font-mono text-[13px]`} spellCheck={false} />
            </div>
            <fieldset>
              <legend className={labelCls}>Options: select the correct one</legend>
              <div className="space-y-2">
                {options.map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correct"
                      checked={correct === i}
                      onChange={() => setCorrect(i)}
                      aria-label={`Option ${i + 1} is correct`}
                      className="size-4 accent-emerald-400"
                    />
                    <input
                      value={o}
                      onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))}
                      required={i < 2}
                      aria-label={`Option ${i + 1}`}
                      placeholder={`Option ${i + 1}${i >= 2 ? " (optional)" : ""}`}
                      className={field}
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          setOptions(options.filter((_, j) => j !== i));
                          setCorrect((c) => (c === i ? 0 : c > i ? c - 1 : c));
                        }}
                        aria-label={`Remove option ${i + 1}`}
                        className="inline-flex min-h-8 min-w-8 items-center justify-center rounded text-zinc-500 hover:text-red-300"
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {options.length < 6 && (
                <button type="button" onClick={() => setOptions([...options, ""])} className="mt-2 inline-flex items-center gap-1 text-xs text-accent hover:underline">
                  <Plus aria-hidden className="size-3.5" /> Add option
                </button>
              )}
            </fieldset>
            <div>
              <label htmlFor="aq-exp" className={labelCls}>Explanation: why the answer is right and the distractors are wrong</label>
              <textarea id="aq-exp" name="explanation" required minLength={5} rows={3} className={field} />
            </div>
          </>
        )}

        <div>
          <label htmlFor="aq-pin" className={labelCls}>Admin PIN (only if ADMIN_PIN is set on the server)</label>
          <input id="aq-pin" type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" className={`${field} max-w-48`} />
        </div>

        <p role="status" className="min-h-5 text-sm">
          {error && <span className="text-red-300">{error}</span>}
          {success && <span className="text-accent">{success}</span>}
        </p>

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="submit" disabled={busy}
            className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            {busy && <Loader2 aria-hidden className="size-4 animate-spin" />}
            Save to Neon
          </button>
        </div>
      </form>
    </Modal>
  );
}
