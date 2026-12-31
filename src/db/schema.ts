import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { Lesson } from "../lib/lesson";

export const resourceTypeEnum = pgEnum("resource_type", ["YOUTUBE", "ARTICLE"]);
export const difficultyEnum = pgEnum("difficulty", ["EASY", "MEDIUM", "HARD"]);

export const modules = pgTable(
  "modules",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    orderIndex: integer("order_index").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    conceptMarkdown: text("concept_markdown").notNull(),
    javaCodeSnippet: text("java_code_snippet").notNull(),
    fileName: text("file_name").notNull(),
    /** Problem-first lesson sections. Null until the row is re-seeded. */
    lesson: jsonb("lesson").$type<Lesson>(),
  },
  (t) => [uniqueIndex("modules_slug_idx").on(t.slug)],
);

export const quizQuestions = pgTable(
  "quiz_questions",
  {
    id: serial("id").primaryKey(),
    moduleId: integer("module_id")
      .notNull()
      .references(() => modules.id, { onDelete: "cascade" }),
    questionText: text("question_text").notNull(),
    codeSnippet: text("code_snippet"),
    options: jsonb("options").$type<string[]>().notNull(),
    correctOptionIndex: integer("correct_option_index").notNull(),
    explanation: text("explanation").notNull(),
    isCustom: boolean("is_custom").notNull().default(false),
  },
  (t) => [index("quiz_questions_module_idx").on(t.moduleId)],
);

export const curatedResources = pgTable(
  "curated_resources",
  {
    id: serial("id").primaryKey(),
    moduleId: integer("module_id")
      .notNull()
      .references(() => modules.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    url: text("url").notNull(),
    resourceType: resourceTypeEnum("resource_type").notNull(),
    sourceName: text("source_name").notNull(),
    durationLabel: text("duration_label").notNull(),
    topicFocus: text("topic_focus"),
  },
  (t) => [index("curated_resources_module_idx").on(t.moduleId)],
);

export const interviewQuestions = pgTable(
  "interview_questions",
  {
    id: serial("id").primaryKey(),
    moduleId: integer("module_id")
      .notNull()
      .references(() => modules.id, { onDelete: "cascade" }),
    difficulty: difficultyEnum("difficulty").notNull(),
    category: text("category").notNull(),
    question: text("question").notNull(),
    elevatorPitch: text("elevator_pitch").notNull(),
    deepExplanation: text("deep_explanation").notNull(),
    codeSnippet: text("code_snippet"),
    followupTrap: text("followup_trap").notNull(),
    isCustom: boolean("is_custom").notNull().default(false),
  },
  (t) => [
    index("interview_questions_module_idx").on(t.moduleId),
    index("interview_questions_category_idx").on(t.category),
  ],
);

export type QuestionStatus = "UNREVIEWED" | "NEEDS_REVISION" | "MASTERED";

export type QuizAttempt = { selected: number; correct: boolean; at: string };

export const userProgress = pgTable(
  "user_progress",
  {
    id: serial("id").primaryKey(),
    userKey: text("user_key").notNull(),
    completedModuleIds: jsonb("completed_module_ids").$type<number[]>().notNull().default([]),
    /** Sub-topic checkboxes, keyed "<moduleId>:<section-slug>". */
    completedSubtopics: jsonb("completed_subtopics").$type<string[]>().notNull().default([]),
    /** quiz question id -> latest attempt */
    quizScores: jsonb("quiz_scores").$type<Record<string, QuizAttempt>>().notNull().default({}),
    /** interview question id -> self-assessment status */
    questionStatuses: jsonb("question_statuses")
      .$type<Record<string, QuestionStatus>>()
      .notNull()
      .default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("user_progress_user_key_idx").on(t.userKey)],
);

export type Module = typeof modules.$inferSelect;
export type QuizQuestion = typeof quizQuestions.$inferSelect;
export type CuratedResource = typeof curatedResources.$inferSelect;
export type InterviewQuestion = typeof interviewQuestions.$inferSelect;
export type UserProgress = typeof userProgress.$inferSelect;
