import { eq, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, hasDatabase, schema } from "@/db";
import type { QuestionStatus, QuizAttempt } from "@/db/schema";
import { jsonError, USER_KEY_RE } from "@/lib/api";
import { EMPTY_PROGRESS, type ProgressState } from "@/lib/types";

const NO_STORE = { "Cache-Control": "private, no-store" };
const STATUSES = new Set<QuestionStatus>(["UNREVIEWED", "NEEDS_REVISION", "MASTERED"]);

/** GET /api/progress?userKey=...: the user's saved progress (empty if none yet). */
export async function GET(request: NextRequest) {
  const userKey = request.nextUrl.searchParams.get("userKey") ?? "";
  if (!USER_KEY_RE.test(userKey)) return jsonError(400, "Invalid userKey");
  if (!hasDatabase()) return NextResponse.json({ persisted: false, progress: null }, { headers: NO_STORE });

  const [row] = await getDb()
    .select()
    .from(schema.userProgress)
    .where(eq(schema.userProgress.userKey, userKey))
    .limit(1);

  return NextResponse.json(
    {
      persisted: true,
      progress: row
        ? ({
            completedModuleIds: row.completedModuleIds,
            completedSubtopics: row.completedSubtopics,
            quizScores: row.quizScores,
            questionStatuses: row.questionStatuses,
          } satisfies ProgressState)
        : null,
      updatedAt: row?.updatedAt ?? null,
    },
    { headers: NO_STORE },
  );
}

/** PUT /api/progress: upsert the full progress document (the client debounces and sends the latest state). */
export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const userKey = body?.userKey;
  if (typeof userKey !== "string" || !USER_KEY_RE.test(userKey)) return jsonError(400, "Invalid userKey");

  const parsed = parseProgress(body?.progress);
  if (!parsed) return jsonError(400, "Invalid progress payload");
  if (!hasDatabase()) return NextResponse.json({ persisted: false }, { headers: NO_STORE });

  const [row] = await getDb()
    .insert(schema.userProgress)
    .values({ userKey, ...parsed })
    .onConflictDoUpdate({
      target: schema.userProgress.userKey,
      set: { ...parsed, updatedAt: sql`now()` },
    })
    .returning({ updatedAt: schema.userProgress.updatedAt });

  return NextResponse.json({ persisted: true, updatedAt: row.updatedAt }, { headers: NO_STORE });
}

function parseProgress(input: unknown): ProgressState | null {
  if (!input || typeof input !== "object") return null;
  const p = { ...EMPTY_PROGRESS, ...(input as Partial<ProgressState>) };

  const ids = p.completedModuleIds;
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every((n) => Number.isInteger(n))) return null;

  const subs = p.completedSubtopics;
  if (!Array.isArray(subs) || subs.length > 2000 || !subs.every((s) => typeof s === "string" && s.length <= 200)) return null;

  const quiz = p.quizScores;
  if (!quiz || typeof quiz !== "object" || Array.isArray(quiz)) return null;
  const quizEntries = Object.entries(quiz);
  if (quizEntries.length > 5000) return null;
  const quizClean: Record<string, QuizAttempt> = {};
  for (const [k, v] of quizEntries) {
    if (!/^\d+$/.test(k) || !v || typeof v !== "object") return null;
    const { selected, correct, at } = v as QuizAttempt;
    if (!Number.isInteger(selected) || typeof correct !== "boolean" || typeof at !== "string") return null;
    quizClean[k] = { selected, correct, at: at.slice(0, 40) };
  }

  const statuses = p.questionStatuses;
  if (!statuses || typeof statuses !== "object" || Array.isArray(statuses)) return null;
  const statusEntries = Object.entries(statuses);
  if (statusEntries.length > 5000) return null;
  const statusClean: Record<string, QuestionStatus> = {};
  for (const [k, v] of statusEntries) {
    if (!/^\d+$/.test(k) || !STATUSES.has(v)) return null;
    if (v !== "UNREVIEWED") statusClean[k] = v; // UNREVIEWED is the implicit default
  }

  return {
    completedModuleIds: [...new Set(ids)],
    completedSubtopics: [...new Set(subs)],
    quizScores: quizClean,
    questionStatuses: statusClean,
  };
}
