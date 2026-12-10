/** Cache tags shared by `cacheTag()` readers and `revalidateTag()` writers. */
export const TAGS = {
  modules: "modules",
  quiz: "quiz-questions",
  resources: "curated-resources",
  interview: "interview-questions",
} as const;

export const ALL_TAGS = Object.values(TAGS);

/** CDN header for read-heavy public endpoints: Vercel's edge serves them for an hour and
 *  revalidates in the background for a day. */
export const PUBLIC_CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
};
