import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

/**
 * Neon's HTTP driver: every query is a single stateless HTTPS round-trip,
 * so serverless functions on Vercel never hold (or exhaust) TCP connections.
 */
let _db: NeonHttpDatabase<typeof schema> | null = null;

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getDb(): NeonHttpDatabase<typeof schema> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and add your Neon connection string.");
  }
  if (!_db) {
    _db = drizzle({ client: neon(url), schema });
  }
  return _db;
}

export { schema };
