"use client";

import {
  BookOpenText,
  Clapperboard,
  Cloud,
  CloudAlert,
  CloudCog,
  HardDrive,
  Loader2,
  Menu,
  MessagesSquare,
  PlusCircle,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, type SubmitEvent } from "react";
import { AddQuestionModal, openAddQuestion } from "./add-question-modal";
import { CopyButton } from "./code-block";
import { ThemeToggle } from "./theme-toggle";
import { Modal } from "./modal";
import { useProgress, type SyncStatus } from "./progress-provider";
import { SidebarContent } from "./sidebar";

const SYNC_UI: Record<SyncStatus, { label: string; icon: typeof Cloud; cls: string }> = {
  idle: { label: "Connecting", icon: CloudCog, cls: "text-zinc-400" },
  loading: { label: "Loading", icon: Loader2, cls: "text-zinc-400 [&>svg]:animate-spin" },
  saving: { label: "Saving", icon: Loader2, cls: "text-zinc-300 [&>svg]:animate-spin" },
  saved: { label: "Synced", icon: Cloud, cls: "text-accent" },
  "local-only": { label: "Local only", icon: HardDrive, cls: "text-amber-300" },
  error: { label: "Offline", icon: CloudAlert, cls: "text-red-300" },
};

function PrimaryNavWithPath() {
  return <PrimaryNav pathname={usePathname()} />;
}

function PrimaryNav({ pathname }: { pathname: string | null }) {
  const navLink = (href: string, label: string, Icon: typeof Cloud, accent = false, short = label) => {
    const active =
      pathname !== null && (href === "/" ? pathname === "/" || pathname.startsWith("/modules") : pathname.startsWith(href));
    return (
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium transition sm:px-3 focus-visible:outline-2 focus-visible:outline-accent ${
          active
            ? accent
              ? "bg-java/15 text-amber-200"
              : "bg-white/[0.07] text-white"
            : accent
              ? "text-amber-200/80 hover:bg-java/10 hover:text-amber-100"
              : "text-zinc-400 hover:bg-white/5 hover:text-white"
        }`}
      >
        <Icon aria-hidden className="size-4 max-[359px]:hidden" />
        <span className="sm:hidden">{short}</span>
        <span className="hidden sm:inline">{label}</span>
      </Link>
    );
  };
  return (
    <nav aria-label="Primary" className="flex items-center gap-1">
      {navLink("/", "Learn", BookOpenText)}
      {navLink("/interview", "Interview Prep", MessagesSquare, true, "Prep")}
    </nav>
  );
}

export function TopNav() {
  const [drawer, setDrawer] = useState(false);
  const [profile, setProfile] = useState(false);
  const { sync, stats } = useProgress();
  const s = SYNC_UI[sync];

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b sm:gap-2 border-line bg-surface/85 px-3 backdrop-blur sm:px-4">
        <button
          type="button"
          onClick={() => setDrawer(true)}
          aria-label="Open module navigation"
          className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-zinc-300 hover:bg-white/5 lg:hidden"
        >
          <Menu aria-hidden className="size-5" />
        </button>

        <Link href="/" className="mr-1 flex shrink-0 items-center gap-2 rounded-md sm:mr-2 focus-visible:outline-2 focus-visible:outline-accent">
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-amber-400 text-zinc-950">
            <Clapperboard aria-hidden className="size-4.5" />
          </span>
          <span className="hidden leading-tight sm:block">
            <span className="block text-sm font-semibold text-white">CineBook Prep</span>
            <span className="block font-mono text-[10.5px] text-zinc-500">Java 25 · Spring Boot 4.2</span>
          </span>
        </Link>

        {/* usePathname is URL data: keep it inside Suspense so the shared App Shell still has the nav. */}
        <Suspense fallback={<PrimaryNav pathname={null} />}>
          <PrimaryNavWithPath />
        </Suspense>

        <div className="ml-auto flex items-center gap-1.5">
          <Link
            href="/interview?mock=1"
            className="hidden items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-sm text-zinc-300 transition hover:border-zinc-500 hover:text-white md:inline-flex"
          >
            <Timer aria-hidden className="size-4 text-java" />
            Mock interview
          </Link>
          <button
            type="button"
            onClick={() => openAddQuestion()}
            className="inline-flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-2 py-1.5 sm:px-2.5 text-sm text-emerald-200 transition hover:bg-accent/20 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <PlusCircle aria-hidden className="size-4" />
            <span className="hidden sm:inline">Add question</span>
            <span className="sr-only sm:hidden">Add question</span>
          </button>
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setProfile(true)}
            aria-label={`Progress sync: ${s.label}. Open profile settings`}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-white/5 ${s.cls}`}
          >
            <s.icon aria-hidden className="size-4" />
            <span className="hidden xl:inline">{s.label}</span>
            <span className="hidden font-mono text-zinc-500 sm:inline">{stats.overallPct}%</span>
          </button>
        </div>
      </header>

      <Modal open={drawer} onClose={() => setDrawer(false)} title="Modules" side="left">
        <div className="-mx-4 -my-4 h-[calc(100dvh-4rem)] sm:-mx-5">
          <SidebarContent onNavigate={() => setDrawer(false)} />
        </div>
      </Modal>

      <ProfileDialog open={profile} onClose={() => setProfile(false)} />
      <AddQuestionModal />
    </>
  );
}

function ProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { userKey, switchUserKey, sync } = useProgress();
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState<string | null>(null);

  function submit(e: SubmitEvent) {
    e.preventDefault();
    const key = draft.trim();
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(key)) {
      setErr("Use 6–64 letters, digits, - or _.");
      return;
    }
    setErr(null);
    switchUserKey(key);
    setDraft("");
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Profile & sync"
      description="Progress is keyed by a profile key, stored in Neon Postgres, and mirrored in this browser."
    >
      <div className="space-y-5 text-sm">
        <div>
          <p className="mb-1 text-xs font-medium text-zinc-400">Your profile key</p>
          <div className="flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2">
            <code className="flex-1 truncate font-mono text-amber-200">{userKey || "…"}</code>
            <CopyButton text={userKey} label="Copy profile key" />
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            Use the same key on another device to continue where you left off. Anyone with the key can see and change
            this progress, so pick something hard to guess.
          </p>
        </div>

        <form onSubmit={submit}>
          <label htmlFor="profile-key" className="mb-1 block text-xs font-medium text-zinc-400">
            Switch to another key (e.g. one from another device, or a memorable one)
          </label>
          <div className="flex gap-2">
            <input
              id="profile-key"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="kunal-sde-prep-2026"
              autoFocus
              aria-describedby="profile-key-err"
              className="flex-1 rounded-md border border-line bg-surface px-3 py-2 font-mono text-sm focus:border-accent/60 focus:outline-none"
            />
            <button type="submit" className="rounded-md bg-accent px-3 py-2 font-semibold text-zinc-950 hover:bg-emerald-300">
              Switch
            </button>
          </div>
          <p id="profile-key-err" role="status" className="mt-1 min-h-4 text-xs text-red-300">
            {err}
          </p>
        </form>

        <p className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-zinc-400">
          Sync status: <span className="text-zinc-200">{SYNC_UI[sync].label}</span>
          {sync === "local-only" && " (DATABASE_URL isn't configured, so progress stays in this browser)."}
          {sync === "error" && " (changes are kept locally and will retry automatically)."}
        </p>
      </div>
    </Modal>
  );
}
