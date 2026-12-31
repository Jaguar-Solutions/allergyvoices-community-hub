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

export const isMetro = (id: string) => Object.keys(METROS).includes(id);

export const IMPORT_KIND = "allergyvoices-directory-import";

export type ReviewStatus = "pending" | "approved" | "needs_fix" | "rejected";

export const REVIEW_LABELS: Record<ReviewStatus, string> = {
  pending: "To review",
  approved: "Approved",
  needs_fix: "Needs a fix",
  rejected: "Left out",
};

/** Wording from a source that helps the reviewer and is not shown to visitors. */
export interface Evidence {
  crossContact?: string;
  readByEye?: string;
}

export interface ImportRow {
  listing: PublicListing;
  evidence: Record<string, Evidence>;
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
    if (l.resources.some((r) => !isWebLink(r.url)) || !isWebLink(l.website)) {
      throw new Error(`"${l.name}" has a link that is not a web address. Nothing was imported.`);
    }
  }
  return file as ImportFile;
}

export const isWebLink = (url: string | undefined) => /^https?:\/\//i.test(url ?? "");

export const isLocal = (row: Pick<DirectoryRow, "business_type">) => row.business_type !== "national";

/** Only what a person approved and the latest import still has. */
export function approvedListings(rows: DirectoryRow[]): PublicListing[] {
  return rows
    .filter((r) => r.status === "approved" && r.in_latest_import)
    .map((r) => r.listing)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export interface Progress {
  total: number;
  decided: number;
  approved: number;
}

export function progress(rows: DirectoryRow[]): Progress {
  const current = rows.filter((r) => r.in_latest_import);
  return {
    total: current.length,
    decided: current.filter((r) => r.status !== "pending").length,
    approved: current.filter((r) => r.status === "approved").length,
  };
}

/** The next restaurant to review: same group (local or national), in name order, starting over at the end. */
export function nextToReview(rows: DirectoryRow[], current: Pick<DirectoryRow, "id" | "name" | "business_type">): DirectoryRow | null {
  const order = (a: { name: string; id: string }, b: { name: string; id: string }) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const waiting = rows
    .filter((r) => r.id !== current.id && r.in_latest_import && r.status === "pending" && isLocal(r) === isLocal(current))
    .sort(order);
  return waiting.find((r) => order(r, current) > 0) ?? waiting[0] ?? null;
}

const MAJOR = ["milk", "egg", "peanut", "tree nut", "fish", "shellfish", "wheat", "soy", "sesame"];

/** Lowercase without accents, so "cafe" finds "Café". */
export const searchable = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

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
