/**
 * Finding the listing a submission is about.
 *
 * The database narrows the search with ILIKE; `sameText` then decides. The
 * second step matters because PostgREST turns `*` into `%` with no way to
 * escape it, so a pattern alone can never be trusted to mean one restaurant.
 */

export function likePattern(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&").replace(/\*/g, "_");
}

export function sameText(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
}
