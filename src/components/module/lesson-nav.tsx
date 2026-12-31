"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { sectionAnchor, type LessonSection, type LessonSectionId } from "@/lib/lesson";

type Props = { sections: readonly LessonSection[]; done: ReadonlySet<LessonSectionId> };

/** Section list with scrollspy: a sticky rail on wide screens, a sticky row of chips below that. */
export function LessonNav({ sections, done }: Props) {
  const [active, setActive] = useState<LessonSectionId | undefined>(sections[0]?.id);
  const listRef = useRef<HTMLOListElement>(null);

  // One observer for every browser: CSS scroll-target-group isn't widely supported yet, and
  // aria-current needs script anyway. A section is current while it crosses the line 30% down.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive((e.target as HTMLElement).dataset.section as LessonSectionId);
        }
      },
      { rootMargin: "-30% 0px -70% 0px" },
    );
    for (const s of sections) {
      const el = document.getElementById(sectionAnchor(s.id));
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [sections]);

  // Deep links: the lesson is streamed in, so the browser may look for the #target before it exists.
  useEffect(() => {
    if (location.hash && window.scrollY === 0) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);

  // Keep the current chip in view. scrollTo on the list itself never moves the page.
  useEffect(() => {
    const list = listRef.current;
    const chip = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !chip || list.scrollWidth <= list.clientWidth) return;
    const offset = chip.getBoundingClientRect().left - list.getBoundingClientRect().left;
    list.scrollTo({ left: list.scrollLeft + offset - 16 });
  }, [active]);

  return (
    <nav
      aria-label="Lesson sections"
      className="sticky top-14 z-20 -mx-4 min-w-0 self-start border-b border-line bg-surface px-4 sm:-mx-6 sm:px-6 xl:top-20 xl:mx-0 xl:border-0 xl:bg-transparent xl:px-0"
    >
      <ol ref={listRef} className="flex gap-1.5 overflow-x-auto py-2 [scrollbar-width:none] xl:flex-col xl:gap-0.5 xl:py-0">
        {sections.map((s, i) => {
          const current = s.id === active;
          const isDone = done.has(s.id);
          return (
            <li key={s.id} className="relative shrink-0">
              <a
                href={`#${sectionAnchor(s.id)}`}
                aria-current={current ? "true" : undefined}
                className={`flex items-center gap-2 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent xl:text-sm ${
                  current
                    ? "border-line bg-panel-2 font-medium text-white"
                    : "border-transparent text-zinc-400 hover:bg-panel hover:text-zinc-200"
                }`}
              >
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] ${
                    isDone ? "border-accent/50 bg-accent/15 text-accent" : "border-line text-zinc-500"
                  }`}
                >
                  {isDone ? <Check aria-hidden className="size-3" /> : i + 1}
                </span>
                {s.title}
                {isDone && <span className="sr-only">(done)</span>}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
