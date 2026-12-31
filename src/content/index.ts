import type { CuratedResource, InterviewQuestion, Module, QuizQuestion } from "@/db/schema";
import { interviewQuestions } from "./interview-questions";
import { module1 } from "./module-1-core-java";
import { module2 } from "./module-2-spring-boot";
import { module3 } from "./module-3-jpa";
import { module4 } from "./module-4-concurrency";
import { module5 } from "./module-5-security";
import { module6 } from "./module-6-async";
import { module7 } from "./module-7-production";

export const seedModules = [module1, module2, module3, module4, module5, module6, module7];

/** Rows exactly as they are stored in Postgres. Ids are deterministic so re-seeding is idempotent
 *  and users' saved progress (keyed by id) stays valid:
 *  - quiz / resources: moduleId * 100 + position (1-based)
 *  - interview: position in the bank (1-based)
 *  - custom rows inserted from the UI start at CUSTOM_ID_START.                                   */
export const CUSTOM_ID_START = 100_000;

export function seedRows() {
  const modules: Module[] = seedModules.map((m) => ({
    id: m.id,
    slug: m.slug,
    orderIndex: m.orderIndex,
    title: m.title,
    summary: m.summary,
    conceptMarkdown: m.conceptMarkdown,
    javaCodeSnippet: m.javaCodeSnippet,
    fileName: m.fileName,
    lesson: m.lesson,
  }));

  const quiz: QuizQuestion[] = seedModules.flatMap((m) =>
    m.quiz.map((q, i) => ({
      id: m.id * 100 + i + 1,
      moduleId: m.id,
      questionText: q.questionText,
      codeSnippet: q.codeSnippet ?? null,
      options: q.options,
      correctOptionIndex: q.correctOptionIndex,
      explanation: q.explanation,
      isCustom: false,
    })),
  );

  const resources: CuratedResource[] = seedModules.flatMap((m) =>
    m.resources.map((r, i) => ({ id: m.id * 100 + i + 1, moduleId: m.id, ...r })),
  );

  const interview: InterviewQuestion[] = interviewQuestions.map((q, i) => ({
    id: i + 1,
    moduleId: q.moduleId,
    difficulty: q.difficulty,
    category: q.category,
    question: q.question,
    elevatorPitch: q.elevatorPitch,
    deepExplanation: q.deepExplanation,
    codeSnippet: q.codeSnippet ?? null,
    followupTrap: q.followupTrap,
    isCustom: false,
  }));

  return { modules, quiz, resources, interview };
}
