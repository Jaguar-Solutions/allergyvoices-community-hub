/** Directory review data access. Runs as the signed-in admin; row security decides what is allowed. */
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { DirectoryRow, ImportFile, ReviewStatus } from "./directory-review";

const COLUMNS =
  "metro, id, name, business_type, listing, evidence, content_version, in_latest_import, status, note, review_reasons, reviewed_at, approval_lapsed";
const PAGE = 500;

export async function fetchDirectory(metro: string): Promise<DirectoryRow[]> {
  const rows: DirectoryRow[] = [];
  // The API returns a limited number of rows without saying it stopped early.
  for (;;) {
    const { data, error } = await supabase
      .from("directory_listings")
      .select(COLUMNS)
      .eq("metro", metro)
      .order("id")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data as unknown as DirectoryRow[]));
    if (data.length < PAGE) return rows;
  }
}

/** Saves a decision on the row as the page showed it, and returns the saved row. */
export async function reviewListing(row: DirectoryRow, status: ReviewStatus, note: string | null): Promise<DirectoryRow> {
  const update = supabase
    .from("directory_listings")
    .update({ status, note })
    .eq("metro", row.metro)
    .eq("id", row.id)
    .eq("content_version", row.content_version);
  // Also refuse if someone decided about it in another tab since.
  const { data, error } = await (row.reviewed_at
    ? update.eq("reviewed_at", row.reviewed_at)
    : update.is("reviewed_at", null)
  ).select(COLUMNS);
  if (error) throw new Error(error.message);
  if (!data.length) throw new Error("This restaurant changed after you opened the page. Check it again, then decide.");
  return data[0] as unknown as DirectoryRow;
}

export interface ImportResult {
  total: number;
  added: number;
  changed: number;
  missing: number;
}

export async function importDirectory(file: ImportFile): Promise<ImportResult> {
  const { data, error } = await supabase.rpc("import_directory_listings", {
    _metro: file.metro,
    _rows: file.rows as unknown as Json,
  });
  if (error) throw new Error(error.message);
  return data as unknown as ImportResult;
}
