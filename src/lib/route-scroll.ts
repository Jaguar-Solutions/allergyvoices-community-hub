/** What to do about scroll and focus after the router's location changes. */
export type RouteMove =
  /** Leave everything to the browser. */
  | { kind: "none" }
  /** Start the page at the top and move focus to its heading. */
  | { kind: "top" }
  /** Scroll to an element and focus it, once it exists. */
  | { kind: "hash"; id: string };

export function hashId(hash: string): string {
  const raw = hash.replace(/^#/, "");
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function routeMove(input: {
  /** True only for the location the page was opened with. */
  first: boolean;
  action: "POP" | "PUSH" | "REPLACE";
  hash: string;
  /** Only the part after "?" changed. False for a link to the current address. */
  filtersOnly?: boolean;
  /** The document itself was opened with the back or forward button. */
  restored?: boolean;
}): RouteMove {
  const id = hashId(input.hash);
  if (input.first) {
    // React has not drawn anything when the browser looks for the target, so
    // a link opened from outside needs the same help as one clicked here.
    return id && !input.restored ? { kind: "hash", id } : { kind: "none" };
  }
  // Back and forward (and native in-page anchors such as the skip link).
  if (input.action === "POP") return { kind: "none" };
  // A page that keeps its filters in the address is still the same page, and
  // moving focus there would interrupt typing.
  if (input.action === "REPLACE" && input.filtersOnly && !id) return { kind: "none" };
  return id ? { kind: "hash", id } : { kind: "top" };
}
