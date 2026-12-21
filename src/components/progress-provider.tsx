"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { QuestionStatus } from "@/db/schema";
import { EMPTY_PROGRESS, type ModuleSummary, type ProgressState } from "@/lib/types";

export type SyncStatus = "idle" | "loading" | "saving" | "saved" | "local-only" | "error";

type Stats = {
  overallPct: number;
  modulesCompleted: number;
  modulesTotal: number;
  quizAnswered: number;
  quizCorrect: number;
  quizTotal: number;
  quizAccuracy: number | null;
  mastered: number;
  needsRevision: number;
  interviewTotal: number;
};

type ProgressContextValue = {
  ready: boolean;
  userKey: string;
  switchUserKey: (key: string) => void;
  progress: ProgressState;
  sync: SyncStatus;
  modules: ModuleSummary[];
  stats: Stats;
  moduleProgress: (moduleId: number) => number;
  toggleModule: (moduleId: number) => void;
  toggleSubtopic: (key: string) => void;
  recordQuiz: (questionId: number, selected: number, correct: boolean) => void;
  resetQuiz: (questionIds: number[]) => void;
  setQuestionStatus: (questionId: number, status: QuestionStatus) => void;
  setQuestionStatuses: (updates: Record<number, QuestionStatus>) => void;
};

const ProgressContext = createContext<ProgressContextValue | null>(null);

const KEY_STORAGE = "cinebook:userKey";
const progressStorage = (key: string) => `cinebook:progress:${key}`;
type LocalRecord = { progress: ProgressState; localUpdatedAt: string };

function newUserKey() {
  return `u-${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;
}

function readLocal(key: string): LocalRecord | null {
  try {
    const raw = localStorage.getItem(progressStorage(key));
    return raw ? (JSON.parse(raw) as LocalRecord) : null;
  } catch {
    return null;
  }
}

export function ProgressProvider({
  children,
  modules,
  interviewIds,
  quizIds,
}: {
  children: ReactNode;
  modules: ModuleSummary[];
  interviewIds: number[];
  quizIds: number[];
}) {
  const [userKey, setUserKey] = useState("");
  const [progress, setProgress] = useState<ProgressState>(EMPTY_PROGRESS);
  const [ready, setReady] = useState(false);
  const [sync, setSync] = useState<SyncStatus>("idle");
  const dirty = useRef(false); // true when local changes haven't reached the server yet
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ userKey: "", progress: EMPTY_PROGRESS });

  // ── Save: debounced PUT of the whole document. ──
  const flush = useCallback(async (keepalive = false) => {
    const { userKey: key, progress: p } = latest.current;
    if (!key || !dirty.current) return;
    dirty.current = false;
    setSync("saving");
    try {
      const res = await fetch("/api/progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userKey: key, progress: p }),
        keepalive,
      });
      if (!res.ok) throw new Error(String(res.status));
      const data: { persisted: boolean } = await res.json();
      setSync(data.persisted ? "saved" : "local-only");
    } catch {
      dirty.current = true; // retry on the next change or page hide
      setSync("error");
    }
  }, []);

  const scheduleSave = useCallback(
    (delay = 600) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void flush(), delay);
    },
    [flush],
  );

  // ── Load: localStorage first (instant), then reconcile with Neon (newest wins). ──
  const load = useCallback(async (key: string) => {
    const local = readLocal(key);
    setProgress(local?.progress ?? EMPTY_PROGRESS);
    setReady(true);
    setSync("loading");
    try {
      const res = await fetch(`/api/progress?userKey=${encodeURIComponent(key)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data: { persisted: boolean; progress: ProgressState | null; updatedAt: string | null } = await res.json();
      if (!data.persisted) return setSync("local-only");
      const serverNewer =
        data.progress && (!local || !data.updatedAt || new Date(data.updatedAt) >= new Date(local.localUpdatedAt));
      if (serverNewer && data.progress) {
        const merged = { ...EMPTY_PROGRESS, ...data.progress };
        setProgress(merged);
        localStorage.setItem(progressStorage(key), JSON.stringify({ progress: merged, localUpdatedAt: data.updatedAt }));
        setSync("saved");
      } else if (local) {
        dirty.current = true; // local is newer (e.g. edited offline): push it up
        scheduleSave(0);
      } else {
        setSync("saved");
      }
    } catch {
      setSync("error");
    }
  }, [scheduleSave]);

  useEffect(() => {
    let key = localStorage.getItem(KEY_STORAGE);
    if (!key) {
      key = newUserKey();
      localStorage.setItem(KEY_STORAGE, key);
    }
    // Syncing with an external system (localStorage + Neon) after mount is the intended use of an
    // effect here: the server render has no access to the browser's profile key.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUserKey(key);
    void load(key);
  }, [load]);

  useEffect(() => {
    latest.current = { userKey, progress };
  }, [userKey, progress]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush(true);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [flush]);

  // Back online: reconcile again, which pushes anything saved while offline.
  useEffect(() => {
    const onOnline = () => {
      if (latest.current.userKey) void load(latest.current.userKey);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [load]);

  /** Optimistic update: state + localStorage immediately, network in the background. */
  const update = useCallback(
    (fn: (p: ProgressState) => ProgressState) => {
      setProgress((prev) => {
        const next = fn(prev);
        const key = latest.current.userKey;
        if (key) {
          localStorage.setItem(progressStorage(key), JSON.stringify({ progress: next, localUpdatedAt: new Date().toISOString() }));
        }
        latest.current = { ...latest.current, progress: next };
        return next;
      });
      dirty.current = true;
      scheduleSave();
    },
    [scheduleSave],
  );

  const toggleIn = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const value = useMemo<ProgressContextValue>(() => {
    const subtopicsDone = new Set(progress.completedSubtopics);
    const moduleProgress = (moduleId: number) => {
      if (progress.completedModuleIds.includes(moduleId)) return 1;
      const m = modules.find((x) => x.id === moduleId);
      if (!m || m.subtopics.length === 0) return 0;
      return m.subtopics.filter((s) => subtopicsDone.has(s.key)).length / m.subtopics.length;
    };

    const quizIdSet = new Set(quizIds.map(String));
    const attempts = Object.entries(progress.quizScores).filter(([id]) => quizIdSet.has(id));
    const quizCorrect = attempts.filter(([, a]) => a.correct).length;
    const interviewIdSet = new Set(interviewIds.map(String));
    const statuses = Object.entries(progress.questionStatuses).filter(([id]) => interviewIdSet.has(id));

    const stats: Stats = {
      overallPct: modules.length
        ? Math.round((modules.reduce((sum, m) => sum + moduleProgress(m.id), 0) / modules.length) * 100)
        : 0,
      modulesCompleted: modules.filter((m) => progress.completedModuleIds.includes(m.id)).length,
      modulesTotal: modules.length,
      quizAnswered: attempts.length,
      quizCorrect,
      quizTotal: quizIds.length,
      quizAccuracy: attempts.length ? Math.round((quizCorrect / attempts.length) * 100) : null,
      mastered: statuses.filter(([, s]) => s === "MASTERED").length,
      needsRevision: statuses.filter(([, s]) => s === "NEEDS_REVISION").length,
      interviewTotal: interviewIds.length,
    };

    return {
      ready,
      userKey,
      switchUserKey: (key: string) => {
        localStorage.setItem(KEY_STORAGE, key);
        dirty.current = false;
        setUserKey(key);
        void load(key);
      },
      progress,
      sync,
      modules,
      stats,
      moduleProgress,
      toggleModule: (id) =>
        update((p) => {
          const completing = !p.completedModuleIds.includes(id);
          const m = modules.find((x) => x.id === id);
          const keys = m?.subtopics.map((s) => s.key) ?? [];
          return {
            ...p,
            completedModuleIds: toggleIn(p.completedModuleIds, id),
            // completing a module ticks all of its sub-topics too
            completedSubtopics: completing ? [...new Set([...p.completedSubtopics, ...keys])] : p.completedSubtopics,
          };
        }),
      toggleSubtopic: (key) => update((p) => ({ ...p, completedSubtopics: toggleIn(p.completedSubtopics, key) })),
      recordQuiz: (questionId, selected, correct) =>
        update((p) => ({
          ...p,
          quizScores: { ...p.quizScores, [questionId]: { selected, correct, at: new Date().toISOString() } },
        })),
      resetQuiz: (ids) =>
        update((p) => {
          const quizScores = { ...p.quizScores };
          for (const id of ids) delete quizScores[id];
          return { ...p, quizScores };
        }),
      setQuestionStatus: (id, status) =>
        update((p) => {
          const questionStatuses = { ...p.questionStatuses };
          if (status === "UNREVIEWED") delete questionStatuses[id];
          else questionStatuses[id] = status;
          return { ...p, questionStatuses };
        }),
      setQuestionStatuses: (updates) =>
        update((p) => {
          const questionStatuses = { ...p.questionStatuses };
          for (const [id, status] of Object.entries(updates)) {
            if (status === "UNREVIEWED") delete questionStatuses[id];
            else questionStatuses[id] = status;
          }
          return { ...p, questionStatuses };
        }),
    };
  }, [progress, modules, quizIds, interviewIds, ready, userKey, sync, update, load]);

  return <ProgressContext value={value}>{children}</ProgressContext>;
}

export function useProgress() {
  const ctx = use(ProgressContext);
  if (!ctx) throw new Error("useProgress must be used inside <ProgressProvider>");
  return ctx;
}
