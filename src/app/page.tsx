import { ArrowRight, Timer } from "lucide-react";
import Link from "next/link";
import { Diagram } from "@/components/diagram";
import { ModuleGrid } from "@/components/module-grid";
import { StatsWidget } from "@/components/stats-widget";

const ARCHITECTURE = `CineBook: the Movie Ticket Booking System you build across all 7 modules
  Browser ─► Spring Security (JWT) ─► Controllers ─► Services (@Transactional) ─► Spring Data JPA ─► PostgreSQL
                                          │                 │                         ▲
                                          │                 ├─► Redis: seat holds (SET NX PX) + @Cacheable schedules
                                          │                 └─► Events ─► @Async email/QR · Outbox ─► Kafka
                                          ▼
                       Payment gateway ──webhook──► idempotent PaymentWebhookService

  Module map:  1 Java 25 domain · 2 REST layers · 3 JPA schema · 4 seat locking · 5 security · 6 async · 7 cache/tests/ops`;

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:space-y-8 sm:px-6 sm:py-8">
      <section>
        <p className="font-mono text-xs uppercase tracking-widest text-accent">Java 25 · Spring Boot 4.2 · PostgreSQL</p>
        <h1 className="mt-2 text-balance text-2xl font-bold tracking-tight text-white sm:text-4xl">
          Learn Spring Boot by building a <span className="text-java">BookMyShow-style</span> booking system,
          then defend it in interviews.
        </h1>
        <p className="mt-3 max-w-3xl text-pretty text-zinc-400">
          Every module uses the same project: <code className="font-mono text-amber-200">Movie</code>,{" "}
          <code className="font-mono text-amber-200">Theater</code>, <code className="font-mono text-amber-200">Show</code>,{" "}
          <code className="font-mono text-amber-200">Seat</code>, <code className="font-mono text-amber-200">Booking</code>,{" "}
          <code className="font-mono text-amber-200">Payment</code>. Read the concept, copy the project code, test yourself, then
          practise the questions interviewers actually ask about seat locking, transactions and idempotency.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/modules/core-java-25" className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-300 sm:w-auto sm:py-2">
            Start module 1 <ArrowRight aria-hidden className="size-4" />
          </Link>
          <Link href="/interview?mock=1" className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-java/40 bg-java/10 px-4 py-2.5 text-sm font-semibold text-amber-100 hover:bg-java/20 sm:w-auto sm:py-2">
            <Timer aria-hidden className="size-4" /> Start a 15-minute mock interview
          </Link>
        </div>
      </section>

      <StatsWidget />

      <Diagram source={ARCHITECTURE} defaultOpen={false} />

      <section aria-labelledby="modules-heading">
        <h2 id="modules-heading" className="mb-3 text-lg font-semibold text-white">Curriculum</h2>
        <ModuleGrid />
      </section>
    </div>
  );
}
