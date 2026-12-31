import "server-only";
import { asc, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { seedRows } from "@/content";
import { getDb, hasDatabase, schema } from "@/db";
import { extractSubtopics } from "./subtopics";
import { TAGS } from "./tags";
import type { InterviewQuestionWithModule, ModuleDetail, ModuleSummary } from "./types";

/**
 * Read path. Every function is a `'use cache'` scope tagged for on-demand invalidation, so pages are
 * prerendered into the static shell and Neon is only queried on a cache miss or after revalidateTag().
 * Without DATABASE_URL the same functions serve the bundled seed content (read-only demo mode).
 */

async function loadAll() {
  if (!hasDatabase()) return seedRows();
  const db = getDb();
  // One HTTP round-trip to Neon for all four reads.
  const [modules, quiz, resources, interview] = await db.batch([
    db.select().from(schema.modules).orderBy(asc(schema.modules.orderIndex)),
    db.select().from(schema.quizQuestions).orderBy(asc(schema.quizQuestions.id)),
    db.select().from(schema.curatedResources).orderBy(asc(schema.curatedResources.id)),
    db.select().from(schema.interviewQuestions).orderBy(asc(schema.interviewQuestions.id)),
  ]);
  return { modules, quiz, resources, interview };
}

export async function getModuleSummaries(): Promise<ModuleSummary[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.modules, TAGS.quiz, TAGS.interview);

  const { modules, quiz, interview } = await loadAll();
  return [...modules]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((m) => ({
      id: m.id,
      slug: m.slug,
      orderIndex: m.orderIndex,
      title: m.title,
      summary: m.summary,
      subtopics: extractSubtopics(m.id, m.conceptMarkdown, m.lesson),
      quizCount: quiz.filter((q) => q.moduleId === m.id).length,
      interviewCount: interview.filter((q) => q.moduleId === m.id).length,
    }));
}

export async function getModuleDetail(slug: string): Promise<ModuleDetail | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.modules, TAGS.quiz, TAGS.resources, TAGS.interview, `module:${slug}`);

  if (!hasDatabase()) {
    const { modules, quiz, resources, interview } = seedRows();
    const m = modules.find((x) => x.slug === slug);
    if (!m) return null;
    return {
      ...m,
      subtopics: extractSubtopics(m.id, m.conceptMarkdown, m.lesson),
      quiz: quiz.filter((q) => q.moduleId === m.id),
      resources: resources.filter((r) => r.moduleId === m.id),
      interview: interview.filter((q) => q.moduleId === m.id),
    };
  }

  const db = getDb();
  const [m] = await db.select().from(schema.modules).where(eq(schema.modules.slug, slug)).limit(1);
  if (!m) return null;
  const [quiz, resources, interview] = await db.batch([
    db.select().from(schema.quizQuestions).where(eq(schema.quizQuestions.moduleId, m.id)).orderBy(asc(schema.quizQuestions.id)),
    db.select().from(schema.curatedResources).where(eq(schema.curatedResources.moduleId, m.id)).orderBy(asc(schema.curatedResources.id)),
    db.select().from(schema.interviewQuestions).where(eq(schema.interviewQuestions.moduleId, m.id)).orderBy(asc(schema.interviewQuestions.id)),
  ]);
  return { ...m, subtopics: extractSubtopics(m.id, m.conceptMarkdown, m.lesson), quiz, resources, interview };
}

export async function getInterviewQuestions(): Promise<InterviewQuestionWithModule[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.interview, TAGS.modules);

  const { modules, interview } = await loadAll();
  const byId = new Map(modules.map((m) => [m.id, m]));
  return interview.map((q) => ({
    ...q,
    moduleTitle: byId.get(q.moduleId)?.title ?? "Unknown module",
    moduleSlug: byId.get(q.moduleId)?.slug ?? "",
  }));
}

/** Ids the progress widget counts against (so deleted custom questions never skew the stats). */
export async function getQuestionIds(): Promise<{ quizIds: number[]; interviewIds: number[] }> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.quiz, TAGS.interview);

  const { quiz, interview } = await loadAll();
  return { quizIds: quiz.map((q) => q.id), interviewIds: interview.map((q) => q.id) };
}
