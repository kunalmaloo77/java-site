/** Connectivity + row-count check against the configured Neon database. Run: npm run db:ping */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
const { neon } = await import("@neondatabase/serverless");

const sql = neon(process.env.DATABASE_URL!);
const t = performance.now();
const [row] = await sql`
  select split_part(version(), ' ', 2) as postgres,
         (select count(*) from modules)::int as modules,
         (select count(*) from quiz_questions)::int as quiz,
         (select count(*) from curated_resources)::int as resources,
         (select count(*) from interview_questions)::int as interview,
         (select count(*) from user_progress)::int as users,
         (select last_value from interview_questions_id_seq)::int as interview_seq`;
console.log(row, `${Math.round(performance.now() - t)}ms`);
