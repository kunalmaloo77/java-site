import { and, eq } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { CATEGORIES } from "@/content/types";
import { getDb, hasDatabase, schema } from "@/db";
import { checkAdminPin, isStr, jsonError } from "@/lib/api";
import { TAGS } from "@/lib/tags";

const DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;

/** Expire immediately: the author expects to see their question on the next render. */
const NOW = { expire: 0 };

/**
 * POST /api/questions: insert a custom quiz or interview question into Neon, then invalidate the
 * cached reads that include it. Body: { kind: "quiz" | "interview", moduleId, ...fields }.
 */
export async function POST(request: NextRequest) {
  const denied = checkAdminPin(request);
  if (denied) return denied;
  if (!hasDatabase()) return jsonError(503, "DATABASE_URL is not configured; custom questions need Neon.");

  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return jsonError(400, "Invalid JSON body");
  const moduleId = Number(b.moduleId);
  if (!Number.isInteger(moduleId)) return jsonError(400, "moduleId is required");

  const db = getDb();
  const [mod] = await db
    .select({ id: schema.modules.id, slug: schema.modules.slug })
    .from(schema.modules)
    .where(eq(schema.modules.id, moduleId));
  if (!mod) return jsonError(400, "Unknown module");

  if (b.kind === "interview") {
    const errors: string[] = [];
    if (!DIFFICULTIES.includes(b.difficulty)) errors.push("difficulty");
    if (!CATEGORIES.includes(b.category)) errors.push("category");
    if (!isStr(b.question, 10, 500)) errors.push("question (10–500 chars)");
    if (!isStr(b.elevatorPitch, 10, 2000)) errors.push("elevatorPitch (10–2000 chars)");
    if (!isStr(b.deepExplanation, 10, 20000)) errors.push("deepExplanation");
    if (!isStr(b.followupTrap, 5, 2000)) errors.push("followupTrap");
    if (b.codeSnippet && !isStr(b.codeSnippet, 1, 20000)) errors.push("codeSnippet");
    if (errors.length) return jsonError(400, "Invalid fields", errors);

    const [row] = await db
      .insert(schema.interviewQuestions)
      .values({
        moduleId,
        difficulty: b.difficulty,
        category: b.category,
        question: b.question.trim(),
        elevatorPitch: b.elevatorPitch.trim(),
        deepExplanation: b.deepExplanation.trim(),
        codeSnippet: b.codeSnippet?.trim() || null,
        followupTrap: b.followupTrap.trim(),
        isCustom: true,
      })
      .returning();
    revalidateTag(TAGS.interview, NOW);
    revalidateTag(`module:${mod.slug}`, NOW);
    return NextResponse.json({ question: row }, { status: 201 });
  }

  if (b.kind === "quiz") {
    const options: unknown = b.options;
    const errors: string[] = [];
    if (!isStr(b.questionText, 10, 1000)) errors.push("questionText (10–1000 chars)");
    if (!Array.isArray(options) || options.length < 2 || options.length > 6 || !options.every((o) => isStr(o, 1, 500)))
      errors.push("options (2–6 non-empty)");
    const correct = Number(b.correctOptionIndex);
    if (!Array.isArray(options) || !Number.isInteger(correct) || correct < 0 || correct >= options.length)
      errors.push("correctOptionIndex");
    if (!isStr(b.explanation, 5, 5000)) errors.push("explanation");
    if (b.codeSnippet && !isStr(b.codeSnippet, 1, 20000)) errors.push("codeSnippet");
    if (errors.length) return jsonError(400, "Invalid fields", errors);

    const [row] = await db
      .insert(schema.quizQuestions)
      .values({
        moduleId,
        questionText: b.questionText.trim(),
        codeSnippet: b.codeSnippet?.trim() || null,
        options: (options as string[]).map((o) => o.trim()),
        correctOptionIndex: correct,
        explanation: b.explanation.trim(),
        isCustom: true,
      })
      .returning();
    revalidateTag(TAGS.quiz, NOW);
    revalidateTag(`module:${mod.slug}`, NOW);
    return NextResponse.json({ question: row }, { status: 201 });
  }

  return jsonError(400, 'kind must be "quiz" or "interview"');
}

/** DELETE /api/questions?kind=interview&id=100001: remove a custom (never a seeded) question. */
export async function DELETE(request: NextRequest) {
  const denied = checkAdminPin(request);
  if (denied) return denied;
  if (!hasDatabase()) return jsonError(503, "DATABASE_URL is not configured.");

  const kind = request.nextUrl.searchParams.get("kind");
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id)) return jsonError(400, "Invalid id");

  const table = kind === "quiz" ? schema.quizQuestions : kind === "interview" ? schema.interviewQuestions : null;
  if (!table) return jsonError(400, 'kind must be "quiz" or "interview"');

  const deleted = await getDb()
    .delete(table)
    .where(and(eq(table.id, id), eq(table.isCustom, true)))
    .returning({ id: table.id });
  if (deleted.length === 0) return jsonError(404, "Custom question not found (seeded questions can't be deleted)");

  revalidateTag(kind === "quiz" ? TAGS.quiz : TAGS.interview, NOW);
  revalidateTag(TAGS.modules, NOW); // module pages embed their questions
  return NextResponse.json({ deleted: id });
}
