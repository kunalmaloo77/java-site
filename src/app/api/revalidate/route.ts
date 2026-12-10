import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { checkAdminPin } from "@/lib/api";
import { ALL_TAGS } from "@/lib/tags";

/** POST /api/revalidate: refresh every cached read (e.g. after re-running the seed against prod). */
export async function POST(request: NextRequest) {
  const denied = checkAdminPin(request);
  if (denied) return denied;
  for (const tag of ALL_TAGS) revalidateTag(tag, "max");
  return NextResponse.json({ revalidated: ALL_TAGS });
}
