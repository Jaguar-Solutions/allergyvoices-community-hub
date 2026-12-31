import { describe, expect, it } from "vitest";
import {
  allergenCheck, IMPORT_KIND, meansWholeMetro, nextToReview, parseImportFile, progress, publishable, publishBlocker, shortReasons, stateOf, type DirectoryRow,
} from "../directory-review";
import type { PublicListing } from "../directory";

const listing = (id: string, over: Partial<PublicListing> = {}): PublicListing => ({
  id, name: id, website: "https://x.example", cuisine: "American", businessType: "independent", origin: "researched",
  resources: [{ type: "allergen-guide", url: "https://x.example/a", action: "Open", summary: "S", allergensNamed: ["milk"], checkedAt: "2026-12-29" }],
  locations: [{ id: `${id}-1`, street: "1 Main St", city: "Cary", zip: "27511", lat: null, lon: null, addressFrom: "restaurant website" }],
  ...over,
});
const row = (id: string, over: Partial<DirectoryRow> = {}): DirectoryRow => ({
  metro: "triangle", id, name: id, business_type: "independent", listing: listing(id), evidence: {}, content_version: 1,
  in_latest_import: true, status: "pending", note: null, review_reasons: [], reviewed_at: null, approval_lapsed: false, ...over,
});

const osm = (id: string) => {
  const l = listing(id);
  return { ...l, locations: [...l.locations, { ...l.locations[0], id: `${id}-2`, addressFrom: "OpenStreetMap" as const }] };
};

describe("state of a restaurant", () => {
  it.each([
    ["passes when every check passed", row("a"), "passed"],
    ["needs a person when nothing assessed it", row("a", { review_reasons: null }), "needs_you"],
    ["needs a person when a check could not settle it", row("a", { review_reasons: ["own-claim"] }), "needs_you"],
    ["needs a person again after an approval lapsed", row("a", { approval_lapsed: true }), "needs_you"],
    ["needs a person again after a fix", row("a", { note: "wrong link" }), "needs_you"],
    ["needs a person when it was put back in the review list", row("a", { reviewed_at: "2026-12-31" }), "needs_you"],
    ["is approved by a person", row("a", { status: "approved", review_reasons: ["own-claim"] }), "approved"],
    ["waits when one address is from map data, even if approved", row("a", { status: "approved", listing: osm("a") }), "waiting"],
    ["is gone when the import dropped it, even if approved", row("a", { status: "approved", in_latest_import: false }), "gone"],
  ])("%s", (_what, r, want) => expect(stateOf(r)).toBe(want));
});

describe("what may be published", () => {
  const random = (id: string, over: Partial<DirectoryRow> = {}) => row(id, { review_reasons: ["random"], ...over });
  it("is what passed or was approved, without notes or evidence", () => {
    const rows = [row("d"), row("a", { status: "approved", evidence: { u: { crossContact: "HIDDEN" } } }), row("b", { review_reasons: null }),
      row("c", { status: "needs_fix", note: "PRIVATE" }), row("e", { status: "rejected", note: "x" }), row("f", { listing: osm("f") }), row("g", { in_latest_import: false })];
    expect(publishable(rows).map((l) => l.id)).toEqual(["a", "d"]);
    expect(JSON.stringify(publishable(rows))).not.toMatch(/PRIVATE|HIDDEN/);
  });
  it("waits for every random check", () => {
    const text = (rows: DirectoryRow[]) => publishBlocker(rows)?.text;
    expect(text([row("a")])).toMatch(/no random checks/);
    expect(text([row("a"), random("b"), random("c", { status: "approved" })])).toBe("1 of 2 random checks left before you can download.");
    expect(publishBlocker([row("a"), random("b", { status: "approved" }), random("c", { status: "rejected", note: "closed" })])).toBeNull();
  });
  it.each([
    ["being fixed", { status: "needs_fix" }],
    ["being fixed, though the import dropped it", { status: "needs_fix", in_latest_import: false }],
    ["fixed but not approved yet", { status: "pending" }],
    ["fixed but not approved, though the import dropped it", { status: "pending", in_latest_import: false }],
  ] as const)("waits for a problem that is %s, and names the restaurant", (_what, over) => {
    const blocker = publishBlocker([row("a"), random("b", { note: "milk missing", ...over }), random("c", { status: "approved" })]);
    expect(blocker?.text).toMatch(/found a problem/);
    expect(blocker?.rows.map((r) => r.id)).toEqual(["b"]);
  });
  it("does not wait for a dropped restaurant that had no problem", () =>
    expect(publishBlocker([row("a"), random("b", { in_latest_import: false }), random("c", { status: "approved" })])).toBeNull());
  it("separates random checks from other restaurants that need a person", () => {
    expect(progress([row("a"), random("b"), random("c", { status: "approved" }), random("e", { status: "needs_fix", note: "x" }),
      row("f", { review_reasons: ["own-claim"] }), row("d", { review_reasons: null, listing: osm("d") })])).toEqual({ random: 3, randomDone: 1, others: 1, left: 2 });
  });
});

it("says in a few words why a restaurant needs a person", () => {
  expect(shortReasons(row("a", { review_reasons: ["own-claim", "random"] }))).toBe("Claim about the whole kitchen, Random check");
  expect(shortReasons(row("a", { review_reasons: null }))).toBe("Not checked automatically yet");
  expect(shortReasons(row("a", { reviewed_at: "2026-12-31" }))).toBe("Put back in the review list");
});

it("knows the names of the whole area", () => {
  for (const all of ["", "Triangle", "Research Triangle, NC", "RTP", "near me", "NC"]) expect(meansWholeMetro("triangle", all)).toBe(true);
  for (const one of ["Cary", "Cary, NC", "27511", "Triangle Town"]) expect(meansWholeMetro("triangle", one)).toBe(false);
});

it("moves to the next restaurant that needs a person, then starts over", () => {
  const need = { review_reasons: ["random"] };
  const rows = [row("ann", need), row("bob", need), row("cat"), row("dan", need), row("eve", { ...need, status: "approved" })];
  expect(nextToReview(rows, row("bob"))?.id).toBe("dan");
  expect(nextToReview(rows, row("dan"))?.id).toBe("ann");
  expect(nextToReview([row("ann", need)], row("ann"))).toBeNull();
});

describe("import file", () => {
  const text = (over: object = {}, l = listing("a")) => JSON.stringify({ kind: IMPORT_KIND, metro: "triangle", rows: [{ listing: l, evidence: {}, reasons: [] }], ...over });
  it("accepts a good file", () => expect(parseImportFile(text()).rows).toHaveLength(1));
  it.each([
    ["not json", "{", /could not be read/],
    ["null", "null", /not a directory import/],
    ["another file", '{"rows":[]}', /not a directory import/],
    ["an unknown metro", text({ metro: "atlantis" }), /does not know/],
    ["a built-in object name", text({ metro: "constructor" }), /does not know/],
    ["no rows", text({ rows: [] }), /no restaurants/],
    ["an empty listing", text({ rows: [{}] }), /incomplete/],
    ["a participating claim", text({}, listing("a", { origin: "joined" as "researched" })), /incomplete/],
    ["a file without reasons", text({ rows: [{ listing: listing("a"), evidence: {} }] }), /older version/],
    ["an unknown reason", text({ rows: [{ listing: listing("a"), evidence: {}, reasons: ["fine"] }] }), /older version/],
    ["a script link", text({}, listing("a", { website: "javascript:alert(1)" })), /not a web address/],
  ])("refuses %s", (_what, input, message) => expect(() => parseImportFile(input)).toThrow(message));
});

it("shows the major allergens that were not recorded", () => {
  const check = allergenCheck({ type: "allergen-guide", allergensNamed: ["milk", "tree nut", "gluten"] });
  expect(check.recorded).toEqual(["milk", "tree nuts", "gluten"]);
  expect(check.notRecorded).toEqual(["egg", "peanut", "fish", "shellfish", "wheat", "soy", "sesame"]);
});

it("does not ask the reviewer to vouch for a guide we could not read", () => {
  expect(allergenCheck({ type: "allergen-guide", allergensNamed: [] })).toEqual({ recorded: [], notRecorded: [], unread: true });
  expect(allergenCheck({ type: "ask-staff", allergensNamed: [] }).notRecorded).toHaveLength(9);
});
