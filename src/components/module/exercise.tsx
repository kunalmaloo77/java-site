import { ChevronRight, KeyRound, Lightbulb } from "lucide-react";
import type { ReactNode } from "react";
import type { Lesson } from "@/lib/lesson";
import { CodeBlock } from "../code-block";
import { Markdown } from "../markdown";

export function Exercise({ exercise }: { exercise: Lesson["exercise"] }) {
  return (
    <div className="space-y-5">
      <Markdown>{exercise.brief}</Markdown>

      <div className="rounded-xl border border-line bg-panel p-3.5 sm:p-5">
        <h4 className="mb-2 font-semibold text-white">You are done when</h4>
        <Markdown className="text-sm">{exercise.acceptanceCriteria.map((c) => `- ${c}`).join("\n")}</Markdown>
      </div>

      <CodeBlock code={exercise.starterCode} lang="java" fileName="Starter code" />

      <div className="space-y-2">
        {exercise.hints.map((hint, i) => (
          <Reveal key={i} icon={<Lightbulb aria-hidden className="size-4 shrink-0 text-java" />} title={`Hint ${i + 1}`}>
            {hint}
          </Reveal>
        ))}
        <Reveal
          icon={<KeyRound aria-hidden className="size-4 shrink-0 text-accent" />}
          title="Reference solution (try it yourself first)"
        >
          {exercise.solution}
        </Reveal>
      </div>
    </div>
  );
}

function Reveal({ icon, title, children }: { icon: ReactNode; title: string; children: string }) {
  return (
    <details className="group rounded-lg border border-line bg-panel">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-200 hover:text-white focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        {icon}
        {title}
        <ChevronRight aria-hidden className="ml-auto size-4 text-zinc-500 transition group-open:rotate-90" />
      </summary>
      <div className="border-t border-line p-3.5 sm:p-4">
        <Markdown className="text-sm">{children}</Markdown>
      </div>
    </details>
  );
}
