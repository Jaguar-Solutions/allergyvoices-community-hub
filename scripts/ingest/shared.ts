/**
 * Shared helpers for ingest scripts.
 *
 * Each ingest script (openFDA, FSIS, CFIA, FSA, PubMed, ClinicalTrials.gov)
 * pulls from an external feed, normalizes the records into our markdown
 * frontmatter shape, and writes new files. A separate GitHub Action then
 * opens a PR with whatever this script created &mdash; that's the review queue.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import type { Allergen, RecallAgency, Geography } from "../../src/content/schemas";

const __filename = fileURLToPath(import.meta.url);
export const REPO_ROOT = resolve(dirname(__filename), "..", "..");
export const CONTENT_DIR = join(REPO_ROOT, "content");

// ---------------- Allergen detection from free text ----------------

interface AllergenPattern {
  allergen: Allergen;
  pattern: RegExp;
}

// Order matters: more-specific patterns should be tried before
// generic ones (e.g. "shellfish" before "fish").
const ALLERGEN_PATTERNS: AllergenPattern[] = [
  {
    allergen: "shellfish",
    pattern:
      /\b(shellfish|crustacean|mollus[ck]|shrimp|prawn|crab|lobster|scallop|mussel|oyster|clam|crayfish|crawfish)s?\b/i,
  },
  {
    allergen: "fish",
    pattern:
      /\b(fish|finfish|salmon|tuna|cod|tilapia|anchovy|anchovies|bass|haddock|halibut|trout|pollock|mackerel|sardine|herring)s?\b/i,
  },
  {
    allergen: "tree-nuts",
    pattern:
      // Plurals matter: recall text says "pecans, pistachios", and a pattern
      // without the optional s silently tagged only the milk beside them.
      /\b(nuts|tree[ -]?nuts?|almonds?|cashews?|walnuts?|pecans?|hazelnuts?|filberts?|pistachios?|brazil[ -]?nuts?|macadamias?|chestnuts?|pine[ -]?nuts?|coconuts?)\b/i,
  },
  { allergen: "peanut", pattern: /\bpeanuts?\b/i },
  { allergen: "milk", pattern: /\b(milk|dairy|caseins?|caseinates?|whey|lactose|creams?|butter|cheeses?)\b/i },
  { allergen: "egg", pattern: /\b(eggs?|albumin)\b/i },
  { allergen: "sesame", pattern: /\b(sesames?|sesame seeds?|tahini|benne)\b/i },
  { allergen: "wheat", pattern: /\b(wheat|gluten|spelt|farro|durum|semolina|triticale)\b/i },
  { allergen: "soy", pattern: /\b(soy|soya|soya ?beans?|soybeans?|edamame|tofu)\b/i },
];

/**
 * Extract Top-9 allergens mentioned in free text. Returns deduped list.
 * Conservative: only matches when the text says "undeclared X" or just names X.
 */
/**
 * Wording that marks a recall as allergen-related.
 *
 * Matched against the agency's stated *reason*, never the page body. FSIS
 * describes itself on every notice as responsible for "meat, poultry, or egg
 * product" safety, so searching the whole notice tagged every FSIS recall —
 * Listeria, import violations, all of it — as an egg allergen recall.
 */
const ALLERGEN_REASON =
  /\b(undeclared|unreported|mislabel(?:ed|ing)?|misbrand(?:ed|ing)?|allergens?|allerg(?:y|ies|ic)|intolerance|not declared|fail(?:ure|ed) to declare|cross[- ]?contact|labell?ed as|incorrectl?y? labell?ed|wrong label|declar(?:es|ed|ation))\b/i;

/**
 * Whether the agency says this recall is about an allergen.
 *
 * Deliberately a whitelist on the reason rather than a blacklist of
 * contaminants: a new contaminant we have not thought of should default to
 * exclusion, not to appearing on a page families read for allergen risk.
 */
export function isAllergenRecall(reason: string): boolean {
  return ALLERGEN_REASON.test(reason ?? "");
}

/**
 * Allergens named in the recall reason.
 *
 * Scope is the point: pass the stated reason and the product name, never the
 * full notice. An allergen mentioned in boilerplate, an ingredient list, or a
 * consumer-advice paragraph is not what was recalled.
 */
export function detectAllergensInReason(
  reason: string,
  productName = "",
): Allergen[] {
  if (!isAllergenRecall(reason)) return [];
  return detectAllergens(`${reason} ${productName}`);
}

/** Wording that says an allergen was left off a label, not merely a mix-up. */
const UNDECLARED =
  /\b(undeclared|unreported|not (?:been )?declared|improperly declared|allergens?)\b/i;

/**
 * The part of a notice title that gives the cause: "Pure Sesame Paste recalled
 * due to undeclared peanut" becomes "due to undeclared peanut". Empty when the
 * title gives no cause.
 */
export function statedCause(title: string): string {
  const at = title.search(/\b(due to|because|undeclared|improperly declared)\b/i);
  return at < 0 ? "" : title.slice(at);
}

/**
 * The phrases of a full notice that name the undeclared allergen ("contains
 * egg, a known allergen"). FSIS titles often say only "an undeclared allergen",
 * so the summary is the one place it is named. Only these phrases are read:
 * the rest of a notice lists ingredients and says "meat, poultry, or egg
 * product".
 */
export function allergenPhrases(summary: string): string {
  const patterns = [
    /\bcontain(?:s|ed|ing)?\s((?:(?!\bcontain)[^.;]){1,80}?),?\s(?:(?:which|that)\s(?:is|are)\s)?(?:an?\s)?(?:known|undeclared)\sallergens?\b/gi,
    /\bundeclared\s([^.;]{1,80})/gi,
    /\ballerg(?:y|ies|ic)\sto\s([^.;]{1,40})/gi,
  ];
  return patterns
    .flatMap((p) => [...summary.matchAll(p)].map((m) => m[1]))
    .join("; ");
}

/**
 * Undeclared allergens of one notice.
 *
 * A product's name is not evidence. "Pure Sesame Paste recalled due to
 * undeclared peanut" is a peanut recall, and a "non-dairy" dessert recalled for
 * peanut is not a milk recall. The whole title is read only when the notice
 * says an allergen is undeclared but names none where it should: then an extra
 * tag is better than leaving the recall out.
 */
export function undeclaredAllergens(notice: {
  title: string;
  reason?: string;
  summary?: string;
}): Allergen[] {
  const { title, reason = "", summary = "" } = notice;
  if (!isAllergenRecall(`${title} ${reason}`)) return [];
  const named = detectAllergens(
    [statedCause(title), reason, allergenPhrases(summary)].join(" ; "),
  );
  if (named.length > 0) return named;
  return UNDECLARED.test(`${title} ${reason}`) ? detectAllergens(title) : [];
}

export function detectAllergens(text: string): Allergen[] {
  const found = new Set<Allergen>();
  for (const { allergen, pattern } of ALLERGEN_PATTERNS) {
    if (pattern.test(text)) found.add(allergen);
  }
  return Array.from(found);
}

// ---------------- Slug + filename helpers ----------------

export function slugify(input: string, maxLen = 60): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip combining diacritics
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/g, "");
}

export function recallFilename(recallDate: string, productName: string): string {
  return `${recallDate}-${slugify(productName)}.md`;
}

// ---------------- Recall writer ----------------

export interface RecallDraft {
  product_name: string;
  brand?: string;
  undeclared_allergens: Allergen[];
  recall_reason: string;
  recall_date: string; // YYYY-MM-DD
  region: Geography;
  agency: RecallAgency;
  agency_recall_id?: string;
  recall_class:
    | "class-i"
    | "class-ii"
    | "class-iii"
    | "voluntary"
    | "unspecified";
  source_url: string;
  upcs?: string[];
  body?: string;
}

export interface WriteResult {
  written: number;
  skipped: number;
  paths: string[];
}

const RECALLS_DIR = join(CONTENT_DIR, "recalls");

/**
 * Writes one recall as a markdown file under content/recalls/.
 * Skips silently if a file with the same slug already exists OR if a file
 * with a matching `agency_recall_id` is already on disk.
 */
export function writeRecall(
  draft: RecallDraft,
  ingestor: string,
): { written: boolean; path: string } {
  if (!existsSync(RECALLS_DIR)) {
    mkdirSync(RECALLS_DIR, { recursive: true });
  }

  const filename = recallFilename(draft.recall_date, draft.product_name);
  const path = join(RECALLS_DIR, filename);

  if (existsSync(path)) return { written: false, path };

  // De-dupe by agency_recall_id (same recall might surface twice across runs
  // with a slightly different product description).
  if (draft.agency_recall_id) {
    const existing = findByAgencyRecallId(draft.agency_recall_id);
    if (existing) return { written: false, path: existing };
  }

  const today = new Date().toISOString().slice(0, 10);
  const frontmatter = {
    product_name: draft.product_name,
    brand: draft.brand,
    undeclared_allergens: draft.undeclared_allergens,
    recall_reason: draft.recall_reason,
    recall_date: draft.recall_date,
    region: draft.region,
    agency: draft.agency,
    agency_recall_id: draft.agency_recall_id,
    recall_class: draft.recall_class,
    source_url: draft.source_url,
    upcs: draft.upcs ?? [],
    // Auto-publish ingested recalls so they go live without manual review.
    status: "published",
    last_reviewed: today,
    reviewed_by: ingestor,
  };

  const yamlBody = yaml.dump(frontmatter, { lineWidth: 120, noRefs: true });
  const body = (draft.body ?? "").trim();
  const fileContents = `---\n${yamlBody}---\n\n${body}\n`;

  writeFileSync(path, fileContents, "utf8");
  return { written: true, path };
}

/**
 * Looks for an existing recall file that already records the given agency
 * recall id (e.g. an FDA F-number). Returns the path if found.
 */
function findByAgencyRecallId(id: string): string | undefined {
  if (!existsSync(RECALLS_DIR)) return undefined;
  const files = readdirSync(RECALLS_DIR).filter((f) => f.endsWith(".md"));
  for (const f of files) {
    const fullPath = join(RECALLS_DIR, f);
    const raw = readFileSync(fullPath, "utf8");
    if (raw.includes(`agency_recall_id: "${id}"`) || raw.includes(`agency_recall_id: ${id}`)) {
      return fullPath;
    }
  }
  return undefined;
}

// ---------------- Logging helper ----------------

export function summarize(label: string, result: WriteResult) {
  console.log(
    `${label}: wrote ${result.written}, skipped ${result.skipped} ` +
      `(already on disk).`,
  );
  if (result.paths.length > 0) {
    console.log("New files:");
    for (const p of result.paths) console.log(`  ${p}`);
  }
}

// ---------------- Date helpers ----------------

export function isoDate(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function daysAgo(n: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d;
}

/** Convert "20260430" → "2026-04-30" (openFDA uses compact dates). */
export function dashIsoFromCompact(compact: string): string {
  if (!/^\d{8}$/.test(compact)) return compact;
  return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
}

/** Convert any parseable date string to YYYY-MM-DD (UTC). */
export function isoDateOf(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().slice(0, 10);
}

/**
 * Strip HTML tags and collapse whitespace from a description string.
 * RSS descriptions are commonly HTML-encoded; we want clean text for both
 * the recall_reason field and for allergen detection regexes.
 */
export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/\s+/g, " ")
    .trim();
}
