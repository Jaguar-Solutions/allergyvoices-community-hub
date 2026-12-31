/**
 * Reviewing researched restaurants before they are published.
 *
 * Pure functions. The rules that protect visitors (an import withdraws an
 * approval when the details changed, only admins may write) are enforced in the
 * database: supabase/migrations/20261231000000_directory_listings.sql.
 */
import { ALLERGENS, RESOURCE_TYPES, type PublicListing, type PublicResource } from "./directory";

/** Every metro area the directory covers. Add a line to open a new one. */
export const METROS: Record<string, string> = { triangle: "Research Triangle, NC" };

/** Words that mean the whole area, so a search for them shows everything. */
const METRO_ALIASES: Record<string, RegExp> = {
  triangle: /^(?:near me|rtp|(?:the )?(?:research )?triangle(?: park| area)?)?[,\s]*(?:nc|n\.c\.|north carolina)?$/i,
};

export const meansWholeMetro = (metro: string, place: string) => METRO_ALIASES[metro]?.test(place.trim()) ?? false;

export const isMetro = (id: string) => Object.keys(METROS).includes(id);

export const IMPORT_KIND = "allergyvoices-directory-import";

export type ReviewStatus = "pending" | "approved" | "needs_fix" | "rejected";

export const REVIEW_LABELS: Record<ReviewStatus, string> = {
  pending: "Not reviewed",
  approved: "Approved",
  needs_fix: "Needs a fix",
  rejected: "Left out",
};

/** Why the automatic checks leave a restaurant to a person. */
export const REASONS = {
  "read-by-eye": "The source is a picture or a tool that our checker cannot read.",
  "own-claim": "The restaurant makes a claim about its whole kitchen or menu.",
  "unread-guide": "We could not read which allergens the guide covers.",
  "no-quote": "Our checker did not find the saved words in the source.",
  "site-down": "The website did not answer at the last check, so what we show is from an earlier one.",
  random: "Random check. If our details are wrong, choose Needs a fix, even if you also want it left out. The whole area waits until it is fixed.",
} as const;

/** The same reasons in a few words, for the list. */
export const SHORT_REASONS: Record<keyof typeof REASONS, string> = {
  "read-by-eye": "Picture or tool our checker can't read",
  "own-claim": "Claim about the whole kitchen",
  "unread-guide": "Guide we couldn't read",
  "no-quote": "Saved words not found",
  "site-down": "Website was down",
  random: "Random check",
};

export type Reason = keyof typeof REASONS;

export const RANDOM_CHECKS = 10;

/** Wording from a source that helps the reviewer and is not shown to visitors. */
export interface Evidence {
  crossContact?: string;
  readByEye?: string;
}

export interface ImportRow {
  listing: PublicListing;
  evidence: Record<string, Evidence>;
  reasons: Reason[];
}

export interface ImportFile {
  kind: typeof IMPORT_KIND;
  metro: string;
  rows: ImportRow[];
}

export interface DirectoryRow {
  metro: string;
  id: string;
  name: string;
  business_type: string;
  listing: PublicListing;
  evidence: Record<string, Evidence>;
  content_version: number;
  in_latest_import: boolean;
  status: ReviewStatus;
  note: string | null;
  /** Null when nothing has assessed the row, which means that a person must. */
  review_reasons: string[] | null;
  reviewed_at: string | null;
  approval_lapsed: boolean;
}

/** Reads a file chosen by the admin. Throws a message that can be shown as it is. */
export function parseImportFile(text: string): ImportFile {
  let file: Partial<ImportFile> | null;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("That file could not be read. Choose the import file that the build made.");
  }
  if (file?.kind !== IMPORT_KIND || !Array.isArray(file.rows)) throw new Error("That is not a directory import file.");
  if (!file.metro || !isMetro(file.metro)) throw new Error(`This site does not know the metro area "${file.metro}" yet.`);
  if (!file.rows.length) throw new Error("The file has no restaurants.");
  for (const row of file.rows) {
    const l = row?.listing;
    if (!l?.id || !l.name || l.origin !== "researched" || !l.resources?.length || !l.locations?.length) {
      throw new Error(`"${l?.name || l?.id || "A restaurant"}" is incomplete in this file. Nothing was imported.`);
    }
    if (!Array.isArray(row.reasons) || row.reasons.some((r) => !Object.keys(REASONS).includes(r))) {
      throw new Error("This file is from an older version of the build. Choose the newest one. Nothing was imported.");
    }
    if (l.resources.some((r) => !isWebLink(r.url)) || !isWebLink(l.website)) {
      throw new Error(`"${l.name}" has a link that is not a web address. Nothing was imported.`);
    }
  }
  return file as ImportFile;
}

export const isWebLink = (url: string | undefined) => /^https?:\/\//i.test(url ?? "");

export type ListingState = "needs_you" | "passed" | "approved" | "needs_fix" | "rejected" | "waiting" | "gone";

export const STATE_LABELS: Record<ListingState, string> = {
  needs_you: "Needs you",
  passed: "Passed automatic checks",
  approved: "Approved by you",
  needs_fix: "Being fixed",
  rejected: "Left out",
  waiting: "Waiting for us to confirm addresses",
  gone: "Not in the latest import",
};

/** Every address was read on the restaurant's own website, so none depends on map data. */
export const addressesConfirmed = (l: PublicListing) =>
  l.locations.length > 0 && l.locations.every((x) => x.addressFrom === "restaurant website");

/** True when the automatic checks are not enough for this row, whatever was decided since. */
export const forPerson = (r: DirectoryRow) =>
  !r.review_reasons || r.review_reasons.length > 0 || r.approval_lapsed || r.note !== null ||
  // Someone put it back in the review list.
  (r.status === "pending" && r.reviewed_at !== null);

export function stateOf(r: DirectoryRow): ListingState {
  if (!r.in_latest_import) return "gone";
  if (r.status === "rejected" || r.status === "needs_fix") return r.status;
  if (!addressesConfirmed(r.listing)) return "waiting";
  // A person read the source, so one failed check later does not undo the approval.
  if (r.status === "approved") return "approved";
  return forPerson(r) ? "needs_you" : "passed";
}

/** What the public page would show: approved by a person, or passed every automatic check. */
export function publishable(rows: DirectoryRow[]): PublicListing[] {
  return rows
    .filter((r) => ["approved", "passed"].includes(stateOf(r)))
    .map((r) => r.listing)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Why this row needs a person, in a few words. */
export function shortReasons(r: DirectoryRow): string {
  if (r.approval_lapsed) return "Details changed since you approved it";
  if (!r.review_reasons) return "Not checked automatically yet";
  const why = r.review_reasons.map((x) => SHORT_REASONS[x as Reason] ?? x).join(", ");
  return why || (r.reviewed_at ? "Put back in the review list" : "");
}

export interface Blocker {
  text: string;
  /** The restaurants with a problem, when that is what blocks. */
  rows: DirectoryRow[];
}

/**
 * Why the area cannot be published yet, or null. The random checks stand in for
 * reading every restaurant, so all of them must be settled first. A problem that
 * one of them found still counts after a later import drops the restaurant.
 */
export function publishBlocker(rows: DirectoryRow[]): Blocker | null {
  const problem = (r: DirectoryRow) => r.status === "needs_fix" || (r.status === "pending" && r.note !== null);
  const random = rows.filter((r) => r.review_reasons?.includes("random") && (r.in_latest_import || problem(r)));
  if (!random.length) return { text: "This import has no random checks. Import the newest file.", rows: [] };
  const found = random.filter(problem);
  if (found.length) return { text: "A random check found a problem, so the area waits until it is fixed and approved, or left out:", rows: found };
  const open = random.filter((r) => ["needs_you", "waiting"].includes(stateOf(r))).length;
  if (open) return { text: `${open} of ${random.length} random checks left before you can download.`, rows: [] };
  return publishable(rows).length ? null : { text: "Nothing is ready to publish.", rows: [] };
}

export interface Progress {
  /** Random checks, which hold back the whole area. */
  random: number;
  randomDone: number;
  /** Other restaurants waiting for a person. Each one holds back only itself. */
  others: number;
  /** Everything waiting for a person. */
  left: number;
}

export function progress(rows: DirectoryRow[]): Progress {
  const isRandom = (r: DirectoryRow) => r.review_reasons?.includes("random") ?? false;
  const random = rows.filter((r) => r.in_latest_import && isRandom(r));
  const waiting = rows.filter((r) => stateOf(r) === "needs_you");
  return {
    random: random.length,
    randomDone: random.filter((r) => ["approved", "rejected"].includes(stateOf(r))).length,
    others: waiting.filter((r) => !isRandom(r)).length,
    left: waiting.length,
  };
}

/** The next restaurant that needs a person, in name order, starting over at the end. */
export function nextToReview(rows: DirectoryRow[], current: Pick<DirectoryRow, "id" | "name">): DirectoryRow | null {
  const order = (a: { name: string; id: string }, b: { name: string; id: string }) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const waiting = rows.filter((r) => r.id !== current.id && stateOf(r) === "needs_you").sort(order);
  return waiting.find((r) => order(r, current) > 0) ?? waiting[0] ?? null;
}

/** Lowercase without accents, so "cafe" finds "Café". */
export const searchable = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const MAJOR = ["milk", "egg", "peanut", "tree nut", "fish", "shellfish", "wheat", "soy", "sesame"];

/** Splits a source's allergens so that a reviewer sees what we did not record as clearly as what we did. */
export function allergenCheck(resource: Pick<PublicResource, "type" | "allergensNamed">) {
  const print = (a: string) => ALLERGENS[a] ?? a;
  // A guide or tool we could not read. Visitors are told that we have not listed what it covers.
  if (RESOURCE_TYPES[resource.type].tier === 0 && !resource.allergensNamed.length) {
    return { recorded: [], notRecorded: [], unread: true };
  }
  return {
    unread: false,
    recorded: resource.allergensNamed.map(print),
    notRecorded: MAJOR.filter((a) => !resource.allergensNamed.includes(a)).map(print),
  };
}
