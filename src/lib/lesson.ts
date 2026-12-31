/** Every module is taught problem-first, in this order. The ids are part of saved progress keys
 *  ("<moduleId>:section-<id>"), so rename titles freely but never ids. */
export const LESSON_SECTIONS = [
  { id: "problem", title: "Problem statement", question: "What real-world problem are we solving?" },
  { id: "naive", title: "Naive implementation", question: "How would a beginner solve it?" },
  { id: "failure", title: "Failure scenario", question: "Where and why does that solution fail?" },
  { id: "mechanics", title: "Internal mechanics", question: "How does the underlying technology work?" },
  { id: "improved", title: "Improved implementation", question: "How do we solve the problem?" },
  { id: "tradeoffs", title: "Trade-offs", question: "When should we choose another approach?" },
  { id: "exercise", title: "Practical exercise", question: "Can you implement it independently?" },
  { id: "interview", title: "Interview questions", question: "Can you explain and defend it?" },
] as const;

export type LessonSection = (typeof LESSON_SECTIONS)[number];
export type LessonSectionId = LessonSection["id"];

/** All strings are markdown except `starterCode`. Use "### " headings: "## " is reserved for the
 *  sub-topics in a module's concept markdown. */
export type Lesson = {
  problem: string;
  naive: string;
  failure: string;
  improved: string;
  tradeoffs: string;
  exercise: {
    brief: string;
    acceptanceCriteria: string[];
    starterCode: string;
    /** From gentle nudge to nearly the answer; revealed one at a time. */
    hints: string[];
    solution: string;
  };
};

const WITHOUT_LESSON = LESSON_SECTIONS.filter((s) => !["problem", "naive", "failure", "tradeoffs"].includes(s.id));

/** Sections with something to show. A database row that was not re-seeded yet has no lesson, but its
 *  concept text, project code, quiz and interview questions still render. */
export function lessonSections(lesson: Lesson | null): readonly LessonSection[] {
  return lesson ? LESSON_SECTIONS : WITHOUT_LESSON;
}

export const sectionAnchor = (id: LessonSectionId) => `section-${id}`;
