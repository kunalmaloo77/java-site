import { sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { connection } from "next/server";
import { CATEGORIES } from "@/content/types";
import { getDb, hasDatabase, schema } from "@/db";
import { getInterviewQuestions } from "@/lib/data";

/**
 * GET /api/mock-interview?count=5&category=...: random questions, spread across modules.
 * Picks one random question per module first (DISTINCT ON + random()), then fills up if needed.
 * Never cached: every mock interview should be different.
 */
export async function GET(request: NextRequest) {
  await connection();
  const count = Math.min(Math.max(Number(request.nextUrl.searchParams.get("count")) || 5, 1), 10);
  const categoryParam = request.nextUrl.searchParams.get("category");
  const category = CATEGORIES.find((c) => c === categoryParam) ?? null;

  let ids: number[];
  if (hasDatabase()) {
    const iq = schema.interviewQuestions;
    const where = category ? sql`where ${iq.category} = ${category}` : sql``;
    const rows = await getDb().execute<{ id: number }>(sql`
      (select id from (
         select distinct on (${iq.moduleId}) ${iq.id} as id from ${iq} ${where}
         order by ${iq.moduleId}, random()) per_module
       order by random() limit ${count})
      union
      (select ${iq.id} as id from ${iq} ${where} order by random() limit ${count})
    `);
    // Postgres returns the per-module picks and the fillers mixed; dedupe, prefer spread, trim.
    ids = [...new Set(rows.rows.map((r) => Number(r.id)))];
  } else {
    ids = shuffle((await getInterviewQuestions()).filter((q) => !category || q.category === category)).map((q) => q.id);
  }

  const all = await getInterviewQuestions();
  const byId = new Map(all.map((q) => [q.id, q]));
  const picked = spreadAcrossModules(ids.map((id) => byId.get(id)).filter((q) => q !== undefined), count);

  return NextResponse.json(
    { questions: picked },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Prefer one question per module, then fill remaining slots. */
function spreadAcrossModules<T extends { moduleId: number }>(qs: T[], count: number): T[] {
  const seen = new Set<number>();
  const first: T[] = [];
  const rest: T[] = [];
  for (const q of shuffle(qs)) (seen.has(q.moduleId) ? rest : (seen.add(q.moduleId), first)).push(q);
  return [...first, ...rest].slice(0, count);
}
