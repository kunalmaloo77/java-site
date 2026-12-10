import type { CuratedResource, InterviewQuestion, Module, QuestionStatus, QuizAttempt, QuizQuestion } from "@/db/schema";
import type { Subtopic } from "./subtopics";

export type { CuratedResource, InterviewQuestion, Module, QuestionStatus, QuizAttempt, QuizQuestion };

export type ModuleSummary = Pick<Module, "id" | "slug" | "orderIndex" | "title" | "summary"> & {
  subtopics: Subtopic[];
  quizCount: number;
  interviewCount: number;
};

export type ModuleDetail = Module & {
  subtopics: Subtopic[];
  quiz: QuizQuestion[];
  resources: CuratedResource[];
  interview: InterviewQuestion[];
};

export type InterviewQuestionWithModule = InterviewQuestion & { moduleTitle: string; moduleSlug: string };

export type ProgressState = {
  completedModuleIds: number[];
  completedSubtopics: string[];
  quizScores: Record<string, QuizAttempt>;
  questionStatuses: Record<string, QuestionStatus>;
};

export const EMPTY_PROGRESS: ProgressState = {
  completedModuleIds: [],
  completedSubtopics: [],
  quizScores: {},
  questionStatuses: {},
};
