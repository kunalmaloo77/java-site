import { lessonSections, sectionAnchor, type Lesson, type LessonSectionId } from "./lesson";

/** A trackable checkbox. Internal mechanics has one per "## " heading of the concept markdown; every
 *  other lesson section is a single checkbox. Shared by server and client so the keys
 *  ("<moduleId>:<slug>" and "<moduleId>:section-<id>") always match. */
export type Subtopic = { key: string; title: string; section: LessonSectionId };

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_~]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function extractSubtopics(moduleId: number, markdown: string, lesson: Lesson | null): Subtopic[] {
  return lessonSections(lesson).flatMap((s): Subtopic[] =>
    s.id === "mechanics"
      ? headings(markdown).map((title) => ({ key: subtopicKey(moduleId, title), title, section: s.id }))
      : [{ key: sectionKey(moduleId, s.id), title: s.title, section: s.id }],
  );
}

function headings(markdown: string): string[] {
  const out: string[] = [];
  let inFence = false;
  for (const line of markdown.split("\n")) {
    if (line.trimStart().startsWith("```")) inFence = !inFence;
    if (!inFence && line.startsWith("## ")) out.push(line.slice(3).trim());
  }
  return out;
}

export function subtopicKey(moduleId: number, title: string): string {
  return `${moduleId}:${slugify(title)}`;
}

export function sectionKey(moduleId: number, id: LessonSectionId): string {
  return `${moduleId}:${sectionAnchor(id)}`;
}
