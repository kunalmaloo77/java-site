import "server-only";
import { NextResponse } from "next/server";

export function jsonError(status: number, error: string, details?: unknown) {
  return NextResponse.json({ error, details }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Optional write protection: when ADMIN_PIN is set, content mutations need a matching x-admin-pin header. */
export function checkAdminPin(request: Request): NextResponse | null {
  const pin = process.env.ADMIN_PIN;
  if (!pin) return null;
  if (request.headers.get("x-admin-pin") !== pin) return jsonError(401, "Invalid or missing admin PIN");
  return null;
}

export const USER_KEY_RE = /^[A-Za-z0-9_-]{6,64}$/;

export const isStr = (v: unknown, min = 1, max = 20_000): v is string =>
  typeof v === "string" && v.trim().length >= min && v.length <= max;
