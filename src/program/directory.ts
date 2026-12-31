/**
 * Rules for the Triangle restaurant discovery inventory.
 *
 * Pure functions, shared by the build, the tests and the browser preview.
 * Three things must hold everywhere:
 *  - a source that does not mention an allergen is "unknown", never clear;
 *  - private notes never reach the public projection;
 *  - a researched restaurant is never shown as participating.
 */

export const RESOURCE_TYPES = {
  "allergen-guide": { badge: "Allergen guide", tier: 0 },
  "interactive-menu": { badge: "Interactive allergen menu", tier: 0 },
  "menu-notes": { badge: "Allergens noted on menu", tier: 1 },
  "allergy-policy": { badge: "Allergy policy", tier: 2 },
  "ask-staff": { badge: "Asks you to tell staff", tier: 3 },
  "dietary-labels": { badge: "Diet labels only", tier: 4 },
} as const;

export type ResourceType = keyof typeof RESOURCE_TYPES;
export type BusinessType = "independent" | "regional" | "bakery-cafe-dessert" | "national";

export const BUSINESS_TYPES: Record<BusinessType, string> = {
  independent: "Independent",
  regional: "Regional group",
  "bakery-cafe-dessert": "Bakery, café or dessert",
  national: "National chain",
};

/** Names used in the data, and how to print them. "nuts" means the source did not say which kind. */
export const ALLERGENS: Record<string, string> = {
  milk: "milk", egg: "egg", peanut: "peanut", "tree nut": "tree nuts", nuts: "nuts (type not stated)",
  fish: "fish", shellfish: "shellfish", wheat: "wheat", soy: "soy", sesame: "sesame", gluten: "gluten",
  chickpea: "chickpea", lentil: "lentil", mustard: "mustard", sulfites: "sulfites", corn: "corn",
  coconut: "coconut", allium: "onion or garlic", nightshade: "nightshades", coriander: "cilantro",
  citrus: "citrus", legume: "legumes",
};

/** Offered in the preview's allergen search. */
/** Chickpea and lentil are left out: no guide names them, so choosing one could only ever say "unknown". */
export const SEARCHABLE_ALLERGENS = [
  "milk", "egg", "peanut", "tree nut", "fish", "shellfish", "wheat", "soy", "sesame", "gluten",
  "mustard", "corn", "coconut",
];

export interface Resource {
  type: ResourceType;
  url: string;
  action: string;
  summary: string;
  allergensNamed: string[];
  quote?: string;
  sourceDate?: string;
  scope?: string;
  gap?: string;
  provider?: string;
  foundOn?: string;
  labels?: string[];
  /** Date a person or browser read a source that text search cannot read. */
  readByEye?: string;
  needsBrowser?: boolean;
  /** Exact words from the source about cross-contact or shared equipment. */
  crossContact?: string;
  /** A full sentence from the source, chosen by a person to show on the card. */
  cardQuote?: string;
  /** The restaurant describes its whole kitchen or menu as free of something. Shown as its own claim. */
  ownClaim?: boolean;
}

export interface Brand {
  id: string;
  name: string;
  domain: string;
  alsoDomains?: string[];
  mapNames?: string[];
  cuisine: string;
  businessType: BusinessType;
  resources: Resource[];
}

// brands.yaml is in a public repository, so a field that is not listed here
// (a business note, an open question) stops the build.
const BRAND_FIELDS = ["id", "name", "domain", "alsoDomains", "mapNames", "cuisine", "businessType", "resources"];
const RESOURCE_FIELDS = [
  "type", "url", "action", "summary", "allergensNamed", "quote", "sourceDate", "scope", "gap", "provider",
  "foundOn", "labels", "readByEye", "needsBrowser", "ownClaim", "crossContact", "cardQuote",
];

export interface Location {
  id: string;
  brandId: string;
  street: string;
  city: string;
  state: string;
  zip: string | null;
  phone?: string | null;
  lat: number | null;
  lon: number | null;
  sources: string[];
  officialUrl?: string;
}

export interface Observation {
  brandId: string;
  url: string;
  checkedAt: string;
  link: string;
  format?: string;
  quoteFound?: boolean | null;
  namedButMissing?: string[];
  /** Which of crossContact and cardQuote were still on the page. */
  wordingFound?: string[];
  /** Set when the site did not answer later. The rest is from the last good check. */
  lastFailure?: { on: string; link: string };
}

export interface Geocode {
  match: string | null;
  zip?: string;
  lat?: number;
  lon?: number;
}

export interface Inventory {
  brands: Brand[];
  locations: Location[];
  observations: Observation[];
  geocodes: Record<string, Geocode>;
}

export interface PublicResource {
  type: ResourceType;
  url: string;
  action: string;
  summary: string;
  allergensNamed: string[];
  quote?: string;
  sourceDate?: string;
  scope?: string;
  gap?: string;
  provider?: string;
  ownClaim?: boolean;
  mentionsCrossContact?: boolean;
  cardQuote?: string;
  format?: string;
  checkedAt: string;
}

export interface PublicLocation {
  id: string;
  street: string;
  city: string;
  zip: string | null;
  lat: number | null;
  lon: number | null;
  addressFrom: "restaurant website" | "OpenStreetMap" | "other listing";
}

export interface PublicListing {
  id: string;
  name: string;
  website: string;
  cuisine: string;
  businessType: BusinessType;
  /** Always "researched" here. Participation is recorded by the restaurant survey, not by research. */
  origin: "researched";
  resources: PublicResource[];
  locations: PublicLocation[];
}

const SAFETY_CLAIMS =
  /\b(?:allerg(?:y|en)[- ]safe|safe for|verified safe|certified|certification|approved|graded?|scores?|rated|ratings?)\b/i;

/**
 * A source counts only if it was opened and its saved evidence was still there.
 * readByEye stands in for text that a program cannot read. It never excuses a
 * quote that has disappeared.
 */
export function resourceIsConfirmed(resource: Resource, seen?: Observation): boolean {
  if (!seen) return false;
  if (seen.link === "needs-browser") return Boolean(resource.readByEye);
  if (seen.link !== "ok" || seen.quoteFound === false || seen.namedButMissing?.length) return false;
  return seen.quoteFound === true || Boolean(resource.readByEye);
}

const seenKey = (brandId: string, url: string) => `${brandId} ${url}`;

export function normalizeName(name: string): string {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
}

function normalizeStreet(street: string): string {
  return street.toLowerCase().split(/,|#|\b(?:ste|suite|unit)\b/)[0]
    .replace(/\b(?:street|st|road|rd|drive|dr|avenue|ave|boulevard|blvd|parkway|pkwy|lane|ln)\b\.?/g, "")
    .replace(/\bnorthwest\b/g, "nw").replace(/\bsouthwest\b/g, "sw")
    .replace(/\bnorth\b/g, "n").replace(/\bsouth\b/g, "s").replace(/\beast\b/g, "e").replace(/\bwest\b/g, "w")
    .replace(/[^a-z0-9]/g, "");
}

const STRAY_TEXT = /(?<!\d)\d{3}-\d{4}(?!\d)|\b(?:address|hours|order|location|directions|close|menu)\b|#\d+ \d+|^\d{3,} \d{3,} /i;

/** Returns every problem found. An empty list means the inventory can be built. */
export function validate({ brands, locations }: Inventory): string[] {
  const problems: string[] = [];
  const once = (map: Map<string, string>, key: string, id: string, what: string) => {
    const other = map.get(key);
    if (other && other !== id) problems.push(`${id}: same ${what} as ${other} (${key})`);
    else if (other) problems.push(`${id}: ${what} listed twice (${key})`);
    map.set(key, id);
  };
  const ids = new Map<string, string>(), names = new Map<string, string>(), domains = new Map<string, string>();
  for (const brand of brands) {
    once(ids, brand.id, brand.id, "id");
    once(names, normalizeName(brand.name), brand.id, "name");
    for (const domain of [brand.domain, ...(brand.alsoDomains ?? [])]) once(domains, domain, brand.id, "domain");
    if (!(brand.businessType in BUSINESS_TYPES)) problems.push(`${brand.id}: unknown business type ${brand.businessType}`);
    if (!brand.resources?.length) problems.push(`${brand.id}: no resource; keep it with the leads`);
    for (const field of Object.keys(brand)) if (!BRAND_FIELDS.includes(field)) problems.push(`${brand.id}: "${field}" does not belong in the public file; use private/notes.yaml`);
    const urls = new Set<string>();
    for (const r of brand.resources ?? []) {
      for (const field of Object.keys(r)) if (!RESOURCE_FIELDS.includes(field)) problems.push(`${brand.id}: "${field}" does not belong in the public file; use private/notes.yaml`);
      if (!(r.type in RESOURCE_TYPES)) problems.push(`${brand.id}: unknown resource type ${r.type}`);
      if (!/^https?:\/\//.test(r.url ?? "")) problems.push(`${brand.id}: bad link ${r.url}`);
      if (urls.has(r.url)) problems.push(`${brand.id}: resource listed twice ${r.url}`);
      urls.add(r.url);
      if (!r.summary || !r.action) problems.push(`${brand.id}: resource needs a summary and an action`);
      if (!r.quote && !r.readByEye) problems.push(`${brand.id}: no saved evidence for ${r.url}`);
      for (const a of r.allergensNamed ?? []) if (!(a in ALLERGENS)) problems.push(`${brand.id}: unknown allergen "${a}"`);
      if (r.type === "dietary-labels" && r.allergensNamed.length) problems.push(`${brand.id}: diet labels cannot name allergens`);
      const claim = [r.summary, r.action, r.gap, r.cardQuote].filter(Boolean).join(" ").match(SAFETY_CLAIMS);
      if (claim) problems.push(`${brand.id}: wording "${claim[0]}" reads as a safety claim`);
    }
  }
  const locationIds = new Map<string, string>(), addresses = new Map<string, string>();
  for (const l of locations) {
    if (!ids.has(l.brandId)) problems.push(`${l.id}: no brand ${l.brandId}`);
    if (STRAY_TEXT.test(l.street)) problems.push(`${l.id}: page text caught in the address "${l.street}"`);
    once(locationIds, l.id, l.id, "location id");
    once(addresses, `${l.brandId} ${normalizeStreet(l.street)} ${l.city}`, l.id, "address");
  }
  return problems;
}

function publicLocation(l: Location, geo?: Geocode): PublicLocation {
  const official = l.sources.includes("official-site");
  const exact = geo?.match === "Exact";
  return {
    id: l.id,
    street: l.street,
    city: l.city,
    zip: (!official && exact && geo.zip) || l.zip || geo?.zip || null,
    // Census positions only. Those in locations.json come from OpenStreetMap, whose license
    // could require us to share the whole list.
    lat: geo?.lat ?? null,
    lon: geo?.lon ?? null,
    addressFrom: official ? "restaurant website" : l.sources.includes("openstreetmap") ? "OpenStreetMap" : "other listing",
  };
}

export const DIET_LABELS_ONLY = "diet labels only";

export interface Projection {
  listings: PublicListing[];
  /** Brands left out: nothing confirmed, no local address, or only diet labels. */
  held: { id: string; reason: string }[];
}

/** Builds what a visitor may see. Fields are copied by name, so new private fields stay private. */
export function project({ brands, locations, observations, geocodes }: Inventory): Projection {
  const seen = new Map(observations.map((o) => [seenKey(o.brandId, o.url), o]));
  const listings: PublicListing[] = [];
  const held: Projection["held"] = [];
  for (const brand of brands) {
    const local = locations.filter((l) => l.brandId === brand.id);
    const confirmed = brand.resources.filter((r) => resourceIsConfirmed(r, seen.get(seenKey(brand.id, r.url))));
    if (!local.length || !confirmed.length) {
      const states = brand.resources.map((r) => seen.get(seenKey(brand.id, r.url))?.link ?? "not checked");
      held.push({ id: brand.id, reason: local.length ? `source not confirmed (${states.join(", ")})` : "no Triangle address" });
      continue;
    }
    // Labels such as "GF" say nothing about most allergies, so they are not enough for a listing.
    if (confirmed.every((r) => r.type === "dietary-labels")) {
      held.push({ id: brand.id, reason: DIET_LABELS_ONLY });
      continue;
    }
    listings.push({
      id: brand.id,
      name: brand.name,
      website: `https://${brand.domain}`,
      cuisine: brand.cuisine,
      businessType: brand.businessType,
      origin: "researched",
      resources: confirmed
        .map((r) => {
          const o = seen.get(seenKey(brand.id, r.url))!;
          return {
            type: r.type, url: r.url, action: r.action, summary: r.summary, allergensNamed: r.allergensNamed,
            quote: r.quote, sourceDate: r.sourceDate, scope: r.scope, gap: r.gap, provider: r.provider, ownClaim: r.ownClaim,
            mentionsCrossContact: Boolean(r.crossContact && o.wordingFound?.includes("crossContact")),
            cardQuote: o.wordingFound?.includes("cardQuote") ? r.cardQuote : undefined,
            format: o.format, checkedAt: o.checkedAt,
          };
        })
        .sort((a, b) => RESOURCE_TYPES[a.type].tier - RESOURCE_TYPES[b.type].tier),
      locations: local.map((l) => publicLocation(l, geocodes[l.id])),
    });
  }
  return { listings, held };
}

const MAJOR = ["milk", "egg", "peanut", "tree nut", "fish", "shellfish", "wheat", "soy", "sesame"];

/**
 * What a family will find in a listing's sources, as facts. Only what is there is
 * listed. There is no score and no "missing" mark: that would grade restaurants
 * that never asked to be listed, and Allergy Voices sells menus.
 */
export function whatYouWillFind({ resources }: Pick<PublicListing, "resources">): string[] {
  const real = resources.filter((r) => r.type !== "dietary-labels");
  const facts = [...new Set(real.map((r) => RESOURCE_TYPES[r.type].badge as string))];
  if (real.some((r) => RESOURCE_TYPES[r.type].tier === 0 && !r.scope && !r.gap && MAJOR.every((a) => r.allergensNamed.includes(a)))) facts.push("Covers all 9 major allergens");
  if (real.some((r) => r.mentionsCrossContact)) facts.push("Mentions cross-contact");
  return facts;
}

/** Questions a restaurant could answer by joining. Shown only beside the invitation. */
export function couldAdd(listing: Pick<PublicListing, "resources">): string {
  return listing.resources.some((r) => r.mentionsCrossContact)
    ? "Families often ask who to talk to and how the kitchen handles an allergy order."
    : "Families often ask about shared fryers and how the kitchen handles an allergy order.";
}

export function joinWords(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface Coverage {
  named: string[];
  /** The source uses a broader word: "nuts" for peanut or tree nut, "legumes" for chickpea or lentil. */
  unclear: string[];
  unknown: string[];
  /** What the sources do say, then what stays unknown. Either can be empty. */
  known: string;
  missing: string;
  sentence: string;
}

const SAYS: Record<ResourceType, [string, string]> = {
  "allergen-guide": ["Guide", "covers"],
  "interactive-menu": ["Interactive menu", "covers"],
  "menu-notes": ["Menu", "mentions"],
  "allergy-policy": ["Policy", "mentions"],
  "ask-staff": ["Notice", "mentions"],
  "dietary-labels": ["Labels", "mention"],
};

const BROADER: Record<string, string> = { peanut: "nuts", "tree nut": "nuts", chickpea: "legume", lentil: "legume" };

/**
 * What a listing's sources say about the allergens a visitor picked. Each
 * allergen is credited only to a source that names it.
 */
export function coverage(listing: Pick<PublicListing, "resources">, wanted: string[]): Coverage {
  const print = (list: string[]) => joinWords(list.map((a) => ALLERGENS[a]));
  const named: string[] = [], unclear: string[] = [], parts: string[] = [];
  const subject = (r: PublicResource) => `${SAYS[r.type][0]}${r.scope ? ` (${r.scope})` : ""}`;
  for (const r of listing.resources) {
    const here = wanted.filter((a) => r.allergensNamed.includes(a) && !named.includes(a));
    if (here.length) parts.push(`${subject(r)} ${SAYS[r.type][1]} ${print(here)}.`);
    named.push(...here);
  }
  for (const r of listing.resources) {
    for (const [word, printed] of [["nuts", "nuts"], ["legume", "legumes"]]) {
      const here = wanted.filter((a) => BROADER[a] === word && r.allergensNamed.includes(word) && !named.includes(a) && !unclear.includes(a));
      if (here.length) parts.push(`${subject(r)} says “${printed}” without naming ${joinWords(here.map((a) => ALLERGENS[a])).replace(" and ", " or ")}.`);
      unclear.push(...here);
    }
  }
  const unknown = wanted.filter((a) => !named.includes(a) && !unclear.includes(a));
  const unread = listing.resources.find((r) => RESOURCE_TYPES[r.type].tier === 0 && !r.allergensNamed.length);
  const missing = !unknown.length ? ""
    : unread ? `We haven't listed which allergens this ${unread.type === "allergen-guide" ? "guide" : "tool"} covers. Open it to check for ${print(unknown).replace(" and ", " or ")}.`
    : `${capital(print(unknown))} coverage unknown.`;
  const known = parts.join(" ");
  return { named, unclear, unknown, known, missing, sentence: [known, missing].filter(Boolean).join(" ") };
}

export function milesBetween(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 7917.5 * Math.asin(Math.sqrt(h));
}

export interface Query {
  place: string;
  name: string;
  localOnly: boolean;
  allergens: string[];
  sort: "detail" | "nearest";
}

export interface Result {
  listing: PublicListing;
  /** The source to show on the card: the most detailed one. */
  lead: PublicResource;
  /** Branches that match the place searched, nearest first. */
  matching: (PublicLocation & { miles: number | null })[];
  coverage: Coverage;
}

/** Middle of the listed restaurants in a city or ZIP. Good enough to order results, not for directions. */
export function placeCenter(listings: PublicListing[], place: string): [number, number] | null {
  const hits = listings.flatMap((l) => l.locations).filter((l) => l.lat !== null && l.lon !== null && inPlace(l, place));
  if (!place.trim() || !hits.length) return null;
  const mean = (pick: (l: PublicLocation) => number) => hits.reduce((sum, l) => sum + pick(l), 0) / hits.length;
  return [mean((l) => l.lat!), mean((l) => l.lon!)];
}

/** "Cary or Apex", "Raleigh/Durham" and "Raleigh, Durham" match either one. */
const inPlace = (l: PublicLocation, place: string) => {
  const typed = place.replace(/[,\s]+(?:usa|u\.s\.a?\.)\s*$/i, "").replace(/,\s*(?:n\.?\s?c\.?|north carolina)\s*$/i, "");
  // With a number it is an address or a ZIP, where commas do not separate cities.
  const parts = typed.split(/\d/.test(typed) ? /\s+(?:or|and)\s+|[/&;]/i : /\s+(?:or|and)\s+|[/&;,-]/i).filter((p) => p.trim());
  return !parts.length || parts.some((p) => inOnePlace(l, p));
};

function inOnePlace(l: PublicLocation, place: string): boolean {
  // "Cary, NC 27513-1234" and "275131234" both mean 27513.
  const zip = place.match(/\b(\d{5})(?:-?\d{4})?\b/);
  if (zip) return l.zip === zip[1];
  // Keep the city from "123 Main St, Cary, NC, USA". The state alone means everywhere.
  const q = `,${place.trim().toLowerCase()}`.replace(/[,\s]+(?:usa|u\.s\.a?\.)$/, "").replace(/[,\s]+(?:n\.?\s?c\.?|north carolina)$/, "").split(",").pop()!.trim();
  if (!q) return /[a-z]/i.test(place);
  if (/^\d+$/.test(q)) return (l.zip ?? "").startsWith(q);
  const city = normalizeName(q);
  return city !== "" && normalizeName(l.city).startsWith(city);
}

const FILLER = new Set(["food", "foods", "restaurant", "restaurants", "place", "places", "near", "me"]);

/** Every word must match, in any order. "Thai food" means "Thai". */
function matchesName(l: PublicListing, typed: string): boolean {
  const text = normalizeName(`${l.name} ${l.cuisine}`);
  if (text.includes(normalizeName(typed))) return true;
  const words = typed.toLowerCase().split(/\s+/).filter((w) => !FILLER.has(w)).map(normalizeName).filter(Boolean);
  return words.length > 0 && words.every((w) => text.includes(w));
}

/**
 * "nearest" orders by distance, then name. "detail" orders by whether the sources
 * name any chosen allergen, how detailed they are, how many chosen allergens they
 * name, then distance, then newest source. Nothing about payment or participation
 * is an input. There is no filter by kind of information, and "nearest" is the
 * default, because Allergy Voices sells allergen menus and must not be seen to
 * push down restaurants that lack one.
 */
export function search(listings: PublicListing[], query: Query): Result[] {
  const center = placeCenter(listings, query.place);
  const wantedName = normalizeName(query.name);
  const results: (Result & { tier: number; miles: number; dated: string })[] = [];
  for (const listing of listings) {
    if (query.localOnly && listing.businessType === "national") continue;
    if (query.name.trim() && !wantedName) continue;
    if (wantedName && !matchesName(listing, query.name)) continue;
    const lead = listing.resources[0];
    const found = coverage(listing, query.allergens);
    const matching = listing.locations
      .filter((l) => inPlace(l, query.place))
      .map((l) => ({ ...l, miles: center && l.lat !== null && l.lon !== null ? milesBetween(center, [l.lat, l.lon]) : null }))
      .sort((a, b) => (a.miles ?? 999) - (b.miles ?? 999) || a.street.localeCompare(b.street));
    if (!matching.length) continue;
    results.push({
      listing, lead, matching, coverage: found,
      tier: RESOURCE_TYPES[lead.type].tier + (query.allergens.length && !found.named.length && !found.unclear.length ? 10 : 0),
      miles: matching[0].miles ?? 999,
      dated: lead.sourceDate ?? "",
    });
  }
  const detail = (a: typeof results[number], b: typeof results[number]) =>
    a.tier - b.tier || b.coverage.named.length - a.coverage.named.length;
  const near = (a: typeof results[number], b: typeof results[number]) => a.miles - b.miles;
  results.sort((a, b) =>
    (query.sort === "nearest" ? near(a, b) : detail(a, b) || near(a, b) || b.dated.localeCompare(a.dated)) || a.listing.name.localeCompare(b.listing.name));
  return results.map(({ listing, lead, matching, coverage: c }) => ({ listing, lead, matching, coverage: c }));
}

const tally = (values: string[]) =>
  Object.fromEntries([...values.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]));

export function counts(listings: PublicListing[]) {
  const locations = listings.flatMap((l) => l.locations);
  const local = listings.filter((l) => l.businessType !== "national");
  const cities = [...new Set(locations.map((l) => l.city))];
  return {
    brands: listings.length,
    locations: locations.length,
    localBrands: local.length,
    localLocations: local.flatMap((l) => l.locations).length,
    brandsByBusinessType: tally(listings.map((l) => l.businessType)),
    brandsByMainResource: tally(listings.map((l) => l.resources[0].type)),
    localBrandsByMainResource: tally(local.map((l) => l.resources[0].type)),
    resourcesByFormat: tally(listings.flatMap((l) => l.resources.map((r) => (r.type === "interactive-menu" ? "interactive tool" : r.format ?? "web page")))),
    locationsByAddressSource: tally(locations.map((l) => l.addressFrom)),
    locationsByCity: tally(locations.map((l) => l.city)),
    brandsWithABranchByCity: Object.fromEntries(
      cities.map((c) => [c, listings.filter((l) => l.locations.some((x) => x.city === c)).length] as const).sort((a, b) => b[1] - a[1])),
  };
}

export function toCsv(listings: PublicListing[]): string {
  // A leading =, +, - or @ would run as a formula when the file is opened in a spreadsheet.
  const cell = (v: unknown) => `"${String(v ?? "").replace(/^(?=[=+\-@])/, "'").replace(/"/g, '""')}"`;
  const head = ["brand", "business_type", "cuisine", "street", "city", "zip", "address_from", "resource_type", "resource_url", "allergens_named", "known_gap", "source_date", "checked", "review_status"];
  const rows = listings.flatMap((b) => b.locations.map((l) => {
    const r = b.resources[0];
    return [b.name, b.businessType, b.cuisine, l.street, l.city, l.zip, l.addressFrom, r.type, r.url, r.allergensNamed.join("; "), r.gap, r.sourceDate, r.checkedAt, "awaiting human review"];
  }));
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
