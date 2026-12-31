import type { Lesson } from "@/lib/lesson";

export type Difficulty = "EASY" | "MEDIUM" | "HARD";

export const CATEGORIES = [
  "Core Java",
  "Spring Boot",
  "JPA & DB",
  "Concurrency & Locking",
  "System Design",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type SeedQuiz = {
  questionText: string;
  codeSnippet?: string;
  options: string[];
  correctOptionIndex: number;
  /** Why the right answer is right AND why the distractors fail. */
  explanation: string;
};

export type SeedResource = {
  title: string;
  url: string;
  resourceType: "YOUTUBE" | "ARTICLE";
  sourceName: string;
  durationLabel: string;
  topicFocus: string;
};

export type SeedModule = {
  id: number;
  slug: string;
  orderIndex: number;
  title: string;
  summary: string;
  /** Problem, naive attempt, failure, improved version, trade-offs and exercise. */
  lesson: Lesson;
  /** The "Internal mechanics" section. Markdown. Every "## " heading becomes a trackable sub-topic. ```diagram fences hold Mermaid source and render as collapsible diagrams. */
  conceptMarkdown: string;
  javaCodeSnippet: string;
  fileName: string;
  quiz: SeedQuiz[];
  resources: SeedResource[];
};

export type SeedInterviewQuestion = {
  moduleId: number;
  difficulty: Difficulty;
  category: Category;
  question: string;
  elevatorPitch: string;
  deepExplanation: string;
  codeSnippet?: string;
  followupTrap: string;
};

/** YouTube links are channel-scoped searches so they never rot when a video is re-uploaded. */
export function yt(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}
