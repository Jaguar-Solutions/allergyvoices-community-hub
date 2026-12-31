import { describe, expect, it } from "vitest";
import { allergenCheck, approvedListings, IMPORT_KIND, nextToReview, parseImportFile, progress, type DirectoryRow } from "../directory-review";
import type { PublicListing } from "../directory";

const listing = (id: string, over: Partial<PublicListing> = {}): PublicListing => ({
  id, name: id, website: "https://x.example", cuisine: "American", businessType: "independent", origin: "researched",
  resources: [{ type: "allergen-guide", url: "https://x.example/a", action: "Open", summary: "S", allergensNamed: ["milk"], checkedAt: "2026-12-29" }],
  locations: [{ id: `${id}-1`, street: "1 Main St", city: "Cary", zip: "27511", lat: null, lon: null, addressFrom: "OpenStreetMap" }],
  ...over,
});
const row = (id: string, over: Partial<DirectoryRow> = {}): DirectoryRow => ({
  metro: "triangle", id, name: id, business_type: "independent", listing: listing(id), evidence: {}, content_version: 1,
  in_latest_import: true, status: "pending", note: null, reviewed_at: null, approval_lapsed: false, ...over,
});

describe("what may be published", () => {
  it("is only approved rows that the latest import still has", () => {
    const rows = [row("d", { status: "approved" }), row("a", { status: "approved" }), row("b"), row("c", { status: "needs_fix" }),
      row("e", { status: "rejected" }), row("f", { status: "approved", in_latest_import: false })];
    expect(approvedListings(rows).map((l) => l.id)).toEqual(["a", "d"]);
    expect(progress(rows)).toEqual({ total: 5, decided: 4, approved: 2 });
  });
  it("carries no review notes or evidence", () => {
    const out = JSON.stringify(approvedListings([row("a", { status: "approved", note: "PRIVATE", evidence: { u: { crossContact: "HIDDEN" } } })]));
    expect(out).not.toMatch(/PRIVATE|HIDDEN/);
  });
});

describe("next to review", () => {
  const rows = [row("ann"), row("bob"), row("cat", { status: "approved" }), row("dan"), row("mac", { business_type: "national" })];
  it("moves forward by name, then starts over", () => {
    expect(nextToReview(rows, row("bob"))?.id).toBe("dan");
    expect(nextToReview(rows, row("dan"))?.id).toBe("ann");
  });
  it("stays with local or national restaurants and stops at the end", () => {
    expect(nextToReview(rows, rows[4])).toBeNull();
    expect(nextToReview([row("ann")], row("ann"))).toBeNull();
  });
});

describe("import file", () => {
  const text = (over: object = {}, l = listing("a")) => JSON.stringify({ kind: IMPORT_KIND, metro: "triangle", rows: [{ listing: l, evidence: {} }], ...over });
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
