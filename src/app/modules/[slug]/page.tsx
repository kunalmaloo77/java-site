import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ModuleWorkspace } from "@/components/module/module-workspace";
import { getModuleDetail, getModuleSummaries } from "@/lib/data";

export async function generateStaticParams() {
  const modules = await getModuleSummaries();
  return modules.map((m) => ({ slug: m.slug }));
}

export async function generateMetadata({ params }: PageProps<"/modules/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const m = await getModuleDetail(slug);
  return m ? { title: m.title, description: m.summary } : { title: "Module not found" };
}

/**
 * `params` is URL data. Known slugs are prerendered with full content (generateStaticParams); for the
 * shared App Shell the read happens inside Suspense so the shell (nav, sidebar) stays static.
 */
export default function ModulePage({ params }: PageProps<"/modules/[slug]">) {
  return (
    <Suspense fallback={<ModuleSkeleton />}>
      <ModuleContent params={params} />
    </Suspense>
  );
}

async function ModuleContent({ params }: { params: PageProps<"/modules/[slug]">["params"] }) {
  const { slug } = await params;
  const [module, all] = await Promise.all([getModuleDetail(slug), getModuleSummaries()]);
  if (!module) notFound();
  const idx = all.findIndex((m) => m.id === module.id);
  return <ModuleWorkspace module={module} prev={all[idx - 1]} next={all[idx + 1]} />;
}

function ModuleSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading module" className="mx-auto max-w-[96rem] animate-pulse space-y-4 px-4 py-6 sm:px-6">
      <div className="h-3 w-40 rounded bg-zinc-800" />
      <div className="h-8 w-2/3 rounded bg-zinc-800" />
      <div className="h-4 w-1/2 rounded bg-zinc-800/70" />
      <div className="h-14 rounded-xl bg-panel" />
      <div className="h-96 rounded-xl bg-panel" />
    </div>
  );
}
