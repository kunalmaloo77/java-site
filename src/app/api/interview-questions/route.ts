import { NextResponse, type NextRequest } from "next/server";
import { getInterviewQuestions } from "@/lib/data";
import { PUBLIC_CACHE_HEADERS } from "@/lib/tags";

/**
 * GET /api/interview-questions?difficulty=HARD&category=System%20Design&moduleId=4&q=idempot
 * Reads come from the tagged data cache; filtering happens in memory. The response is edge-cached
 * per URL (Vercel includes the query string in the CDN cache key).
 */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const difficulty = p.get("difficulty")?.toUpperCase();
  const category = p.get("category");
  const moduleId = p.get("moduleId") ? Number(p.get("moduleId")) : null;
  const q = p.get("q")?.toLowerCase().trim();

  const questions = (await getInterviewQuestions()).filter(
    (x) =>
      (!difficulty || x.difficulty === difficulty) &&
      (!category || x.category === category) &&
      (moduleId === null || x.moduleId === moduleId) &&
      (!q || `${x.question} ${x.elevatorPitch}`.toLowerCase().includes(q)),
  );
  return NextResponse.json({ count: questions.length, questions }, { headers: PUBLIC_CACHE_HEADERS });
}
