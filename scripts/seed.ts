/**
 * Idempotent seed: upserts every module, quiz question, resource and interview question by its
 * deterministic id. Safe to run any number of times. Rows you added from the UI (is_custom = true)
 * are never touched. Run with: npm run db:seed
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });

import { getTableColumns, inArray, and, eq, not, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { getDb, schema } from "../src/db";
import { CUSTOM_ID_START, seedRows } from "../src/content";

/** `SET col = excluded.col` for every column except the primary key. */
function excludedSet(table: PgTable): Record<string, SQL> {
  const set: Record<string, SQL> = {};
  for (const [key, col] of Object.entries(getTableColumns(table))) {
    if (col.primary) continue;
    set[key] = sql.raw(`excluded."${col.name}"`);
  }
  return set;
}

async function main() {
  const db = getDb();
  const { modules, quiz, resources, interview } = seedRows();
  const { modules: m, quizQuestions: q, curatedResources: r, interviewQuestions: iq } = schema;
  const started = performance.now();

  // neon-http batch = one HTTP round-trip, executed in a single transaction.
  await db.batch([
    db.insert(m).values(modules).onConflictDoUpdate({ target: m.id, set: excludedSet(m) }),
    db.insert(q).values(quiz).onConflictDoUpdate({ target: q.id, set: excludedSet(q) }),
    db.insert(r).values(resources).onConflictDoUpdate({ target: r.id, set: excludedSet(r) }),
    db.insert(iq).values(interview).onConflictDoUpdate({ target: iq.id, set: excludedSet(iq) }),
    // Remove seeded rows that no longer exist in the content files (never custom ones).
    db.delete(q).where(and(eq(q.isCustom, false), not(inArray(q.id, quiz.map((x) => x.id))))),
    db.delete(iq).where(and(eq(iq.isCustom, false), not(inArray(iq.id, interview.map((x) => x.id))))),
    db.delete(r).where(not(inArray(r.id, resources.map((x) => x.id)))),
    // Keep serial sequences ahead of seeded ids; custom rows start at CUSTOM_ID_START.
    db.execute(sql.raw(`select setval(pg_get_serial_sequence('modules','id'), greatest((select max(id) from modules), 1))`)),
    ...(["quiz_questions", "curated_resources", "interview_questions"] as const).map((t) =>
      db.execute(
        sql.raw(
          `select setval(pg_get_serial_sequence('${t}','id'), greatest((select max(id) from ${t}), ${CUSTOM_ID_START - 1}))`,
        ),
      ),
    ),
  ]);

  console.log(
    `Seeded ${modules.length} modules, ${quiz.length} quiz questions, ${resources.length} resources, ` +
      `${interview.length} interview questions in ${Math.round(performance.now() - started)}ms.`,
  );
  console.log("If the app is already deployed, call POST /api/revalidate to refresh cached pages.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
