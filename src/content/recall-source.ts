import type { RecallAlert } from "./schemas";

/**
 * FDA's own searchable list of recalls. The openFDA data feed we read from has
 * no page per recall, only raw JSON, so people are sent here with the recall
 * number to look up.
 */
export const FDA_ENFORCEMENT_REPORTS = "https://www.accessdata.fda.gov/scripts/ires/index.cfm";

/** FDA recall numbers look like H-0211-2027. Unnumbered records say "N/A". */
export function fdaRecallNumber(id: string | undefined): string | undefined {
  const value = id?.trim();
  return value && /^[A-Z]-\d+-\d{4}$/.test(value) ? value : undefined;
}

export interface OfficialSource {
  url: string;
  label: string;
  /** Shown where the link opens a search page rather than the recall itself. */
  lookUp?: string;
}

/** Where "official source" should lead. Older files hold the JSON address. */
export function officialSource(
  recall: Pick<RecallAlert, "source_url" | "agency_recall_id">,
): OfficialSource {
  const { hostname } = new URL(recall.source_url);
  if (hostname !== "api.fda.gov" && recall.source_url !== FDA_ENFORCEMENT_REPORTS) {
    return { url: recall.source_url, label: "Official source" };
  }
  return {
    url: FDA_ENFORCEMENT_REPORTS,
    label: "Look it up at FDA",
    lookUp: fdaRecallNumber(recall.agency_recall_id),
  };
}
