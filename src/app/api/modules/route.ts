import { NextResponse } from "next/server";
import { getModuleSummaries } from "@/lib/data";
import { PUBLIC_CACHE_HEADERS } from "@/lib/tags";

/** GET /api/modules: module list with sub-topics and question counts. Edge-cached. */
export async function GET() {
  const modules = await getModuleSummaries();
  return NextResponse.json({ modules }, { headers: PUBLIC_CACHE_HEADERS });
}
