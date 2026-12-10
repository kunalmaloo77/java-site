/** Sub-topics are the "## " headings of a module's concept markdown. Shared by server and client
 *  so the checkbox keys ("<moduleId>:<slug>") always match. */
export type Subtopic = { key: string; title: string };

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_~]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function extractSubtopics(moduleId: number, markdown: string): Subtopic[] {
  const out: Subtopic[] = [];
  let inFence = false;
  for (const line of markdown.split("\n")) {
    if (line.trimStart().startsWith("```")) inFence = !inFence;
    if (!inFence && line.startsWith("## ")) {
      const title = line.slice(3).trim();
      out.push({ key: subtopicKey(moduleId, title), title });
    }
  }
  return out;
}

export function subtopicKey(moduleId: number, title: string): string {
  return `${moduleId}:${slugify(title)}`;
}
