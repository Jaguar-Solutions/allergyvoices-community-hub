import { describe, expect, it } from "vitest";
import { counts, coverage, project, search, toCsv, validate, whatYouWillFind, type Brand, type Inventory, type Location, type PublicListing, type Query } from "../directory";

const brand = (over: Partial<Brand> = {}): Brand => ({
  id: "olive", name: "Olive & Oak", domain: "olive.example", cuisine: "American", businessType: "independent",
  resources: [{ type: "allergen-guide", url: "https://olive.example/a", action: "Open guide", summary: "Guide by dish.", allergensNamed: ["egg", "peanut", "sesame"], quote: "Contains egg" }],
  ...over,
});
const place = (over: Partial<Location> = {}): Location => ({
  id: "olive--cary-1", brandId: "olive", street: "1 Main Street", city: "Cary", state: "NC", zip: "27511", lat: 35.78, lon: -78.78, sources: ["official-site"], ...over,
});
const inventory = (over: Partial<Inventory> = {}): Inventory => ({
  brands: [brand()], locations: [place()], geocodes: {},
  observations: [{ brandId: "olive", url: "https://olive.example/a", checkedAt: "2026-12-29", link: "ok", quoteFound: true, namedButMissing: [] }],
  ...over,
});
const query = (over: Partial<Query> = {}): Query => ({ place: "", name: "", localOnly: false, allergens: [], sort: "detail", ...over });

describe("coverage", () => {
  const family = ["egg", "peanut", "sesame", "chickpea", "lentil"];
  it("says what a guide covers and what is unknown", () => {
    expect(coverage(project(inventory()).listings[0], family).sentence)
      .toBe("Guide covers egg, peanut and sesame. Chickpea and lentil coverage unknown.");
  });
  it("does not turn an unmentioned allergen into anything but unknown", () => {
    const silent = project(inventory({ brands: [brand({ resources: [{ ...brand().resources[0], type: "ask-staff", allergensNamed: [] }] })] })).listings[0];
    expect(coverage(silent, family)).toMatchObject({ named: [], unknown: family });
  });
  it("does not read an unspecified 'nuts' as peanut or tree nut", () => {
    const c = coverage({ resources: [{ ...project(inventory()).listings[0].resources[0], allergensNamed: ["nuts"] }] }, ["peanut", "tree nut", "egg"]);
    expect(c.named).toEqual([]);
    expect(c.sentence).toBe("Guide says “nuts” without naming peanut or tree nuts. Egg coverage unknown.");
  });
  it("credits each allergen to the source that names it, with its limits", () => {
    const [guide] = project(inventory()).listings[0].resources;
    const policy = { ...guide, type: "allergy-policy" as const, scope: "Catering only", allergensNamed: ["sesame", "peanut"] };
    expect(coverage({ resources: [{ ...guide, allergensNamed: ["egg"] }, policy] }, ["egg", "peanut", "sesame"]).sentence)
      .toBe("Guide covers egg. Policy (Catering only) mentions peanut and sesame.");
  });
  it("says a legume column does not name chickpea or lentil", () => {
    expect(coverage({ resources: [{ ...project(inventory()).listings[0].resources[0], allergensNamed: ["legume"] }] }, ["chickpea", "lentil"]))
      .toMatchObject({ named: [], sentence: "Guide says “legumes” without naming chickpea or lentil." });
  });
  it("does not call allergens unknown when nobody has listed what a guide covers", () => {
    expect(coverage({ resources: [{ ...project(inventory()).listings[0].resources[0], allergensNamed: [] }] }, ["egg"]).sentence)
      .toBe("We haven't listed which allergens this guide covers. Open it to check for egg.");
  });
  it("does not read gluten as wheat", () => {
    expect(coverage({ resources: [{ ...project(inventory()).listings[0].resources[0], allergensNamed: ["gluten"] }] }, ["wheat"]).unknown).toEqual(["wheat"]);
  });
});

describe("validate", () => {
  it("accepts a sound inventory", () => expect(validate(inventory())).toEqual([]));
  it("catches a brand entered twice under another id, spelling or domain", () => {
    const other = (over: Partial<Brand>) => validate(inventory({ brands: [brand(), brand({ id: "b", name: "B", domain: "b.example", ...over })] }));
    expect(other({ name: "Olive and Oak" })).toEqual([expect.stringContaining("same name as olive")]);
    expect(other({ domain: "olive.example" })).toEqual([expect.stringContaining("same domain as olive")]);
  });
  it("catches one address written two ways", () => {
    expect(validate(inventory({ locations: [place(), place({ id: "x", street: "1 Main St, Ste 4" })] }))).toEqual([expect.stringContaining("same address")]);
  });
  it("keeps private notes and stray page text out of the public files", () => {
    const noted = Object.assign(brand(), { openQuestions: "ask owner" });
    expect(validate(inventory({ brands: [noted] }))).toEqual([expect.stringContaining('"openQuestions" does not belong')]);
    expect(validate(inventory({ locations: [place({ street: "24 Hours ADDRESS 3215 Wake Forest Rd" })] }))).toEqual([expect.stringContaining("page text")]);
  });
  it("rejects missing evidence, safety wording and allergens on diet labels", () => {
    const r = brand().resources[0];
    const problems = validate(inventory({ brands: [brand({ resources: [
      { ...r, quote: undefined }, { ...r, url: "https://olive.example/b", summary: "Certified kitchen." }, { ...r, url: "https://olive.example/c", type: "dietary-labels" },
    ] })] })).join("\n");
    expect(problems).toMatch(/no saved evidence/);
    expect(problems).toMatch(/"Certified" reads as a safety claim/);
    expect(problems).toMatch(/diet labels cannot name allergens/);
  });
});

describe("project", () => {
  it("leaves internal fields out, including ones added later", () => {
    const secret = Object.assign(brand(), { openQuestions: "PRIVATE-1", menuBuilderFit: "PRIVATE-2" });
    secret.resources = [{ ...secret.resources[0], readByEye: "PRIVATE-3", note: "PRIVATE-4" } as Brand["resources"][0]];
    const { listings } = project(inventory({ brands: [secret], locations: [{ ...place(), note: "PRIVATE-5" } as Location] }));
    expect(listings).toHaveLength(1);
    expect(JSON.stringify(listings)).not.toContain("PRIVATE");
  });
  it.each([
    ["the quote is gone from a source someone read by eye", { quoteFound: false, eye: true }], ["the link is broken", { link: "http-error" }], ["the quote is gone", { quoteFound: false }], ["a named allergen is gone", { namedButMissing: ["egg"] }],
  ])("holds a brand back when %s", (_, change) => {
    const base = inventory("eye" in change ? { brands: [brand({ resources: [{ ...brand().resources[0], readByEye: "2026-12-29" }] })] } : {});
    const { listings, held } = project({ ...base, observations: [{ ...base.observations[0], ...change }] });
    expect(listings).toEqual([]);
    expect(held.map((h) => h.id)).toEqual(["olive"]);
  });
  it("holds a brand with no local address or no check", () => {
    expect(project(inventory({ locations: [] })).held[0].reason).toBe("no Triangle address");
    expect(project(inventory({ observations: [] })).listings).toEqual([]);
  });
  it("leaves out a brand with only diet labels, but keeps labels beside a real source", () => {
    const labels = { ...brand().resources[0], type: "dietary-labels" as const, url: "https://olive.example/d", allergensNamed: [] };
    const seen = inventory().observations[0];
    const observations = [seen, { ...seen, url: labels.url }];
    const only = project(inventory({ brands: [brand({ resources: [labels] })], observations }));
    expect(only.listings).toEqual([]);
    expect(only.held[0].reason).toBe("diet labels only");
    expect(project(inventory({ brands: [brand({ resources: [...brand().resources, labels] })], observations })).listings[0].resources).toHaveLength(2);
  });
  it("gives the same result when the same data is imported again", () => {
    expect(project(inventory())).toEqual(project(inventory()));
  });
  it("replaces a map ZIP with an exact Census ZIP, but not one from the restaurant", () => {
    const geocodes = { "olive--cary-1": { match: "Exact", zip: "27513" } };
    expect(project(inventory({ geocodes })).listings[0].locations[0].zip).toBe("27511");
    expect(project(inventory({ geocodes, locations: [place({ sources: ["openstreetmap"] })] })).listings[0].locations[0].zip).toBe("27513");
  });
});

describe("search", () => {
  const listing = (id: string, over: Partial<PublicListing> = {}): PublicListing => ({ ...project(inventory()).listings[0], id, name: id, ...over });
  const policy = { ...listing("x").resources[0], type: "allergy-policy" as const };
  it("groups branches and returns only those in the place searched", () => {
    const l = project(inventory({ locations: [place(), place({ id: "olive--durham-2", city: "Durham", zip: "27701", street: "2 Oak Ave" })] })).listings;
    expect(search(l, query({ place: "cary, NC" }))[0].matching.map((m) => m.city)).toEqual(["Cary"]);
    expect(search(l, query({ place: "27701" }))[0].matching.map((m) => m.city)).toEqual(["Durham"]);
    expect(search(l, query())[0].matching).toHaveLength(2);
    for (const typed of ["Cary, NC 27511", "27511-1234", "275111234", " 27511 ", "Cary, N.C.", "Cary, NC, USA", "123 Main St, Cary"]) {
      expect(search(l, query({ place: typed }))[0]?.matching.map((m) => m.city), typed).toEqual(["Cary"]);
    }
    expect(search(l, query({ place: "NC" }))[0].matching).toHaveLength(2);
    for (const typed of ["!!!", "<>", "Boston"]) expect(search(l, query({ place: typed })), typed).toEqual([]);
    expect(search(l, query({ name: "!!!" }))).toEqual([]);
  });
  it("matches either of two places, and every word of a name", () => {
    const l = [listing("Bangkok House", { cuisine: "Thai" }), listing("Olive", { cuisine: "Italian" })];
    for (const both of ["Raleigh/Cary", "Cary, Raleigh", "Cary-Raleigh, NC"]) expect(search(l, query({ place: both })), both).toHaveLength(2);
    expect(search(l, query({ place: "Boston or Cary, NC" }))).toHaveLength(2);
    expect(search(l, query({ place: "Boston or Raleigh" }))).toEqual([]);
    const named = (name: string) => search(l, query({ name })).map((r) => r.listing.id);
    expect(named("thai food")).toEqual(["Bangkok House"]);
    expect(named("thai bangkok")).toEqual(["Bangkok House"]);
    expect(named("thai pizza")).toEqual([]);
    expect(named("food")).toEqual([]);
  });
  it("puts detailed sources first and ignores business type", () => {
    const l = [listing("policy", { resources: [policy] }), listing("chain", { businessType: "national" }), listing("local")];
    expect(search(l, query()).map((r) => r.listing.id)).toEqual(["chain", "local", "policy"]);
    expect(search(l, query({ localOnly: true })).map((r) => r.listing.id)).toEqual(["local", "policy"]);
    const silent = listing("silent", { resources: [{ ...listing("x").resources[0], allergensNamed: [] }] });
    expect(search([silent, l[0]], query({ allergens: ["egg"] })).map((r) => r.listing.id)).toEqual(["policy", "silent"]);
  });
  it("does not let the kind of information change the nearest order", () => {
    const at = (id: string, lat: number, over: Partial<PublicListing> = {}) =>
      listing(id, { ...over, locations: [{ ...listing("x").locations[0], id, lat }] });
    const l = [at("guide", 35.9), at("a", 35.78, { resources: [policy] }), at("b", 35.78)];
    const order = (over: Partial<Query>) => search(l, query({ sort: "nearest", allergens: ["egg"], ...over })).map((r) => r.listing.id);
    expect(order({ place: "Cary" })).toEqual(["a", "b", "guide"]);
    expect(order({})).toEqual(["a", "b", "guide"]);
    const byName = [listing("Zed"), listing("Ash", { resources: [policy] })];
    expect(search(byName, query({ sort: "nearest" })).map((r) => r.listing.id)).toEqual(["Ash", "Zed"]);
  });
});

describe("what you'll find", () => {
  const all = ["milk", "egg", "peanut", "tree nut", "fish", "shellfish", "wheat", "soy", "sesame"];
  const facts = (over: object, seen: object = {}) => whatYouWillFind(project(inventory({
    brands: [brand({ resources: [{ ...brand().resources[0], ...over }] })],
    observations: [{ ...inventory().observations[0], ...seen }],
  })).listings[0]);
  it("lists only what is there, without a score or a missing mark", () => {
    expect(facts({})).toEqual(["Allergen guide"]);
    expect(facts({ allergensNamed: all })).toEqual(["Allergen guide", "Covers all 9 major allergens"]);
    expect(facts({ allergensNamed: all.slice(1) })).toEqual(["Allergen guide"]);
    expect(facts({ allergensNamed: all, scope: "Catering only" })).toEqual(["Allergen guide"]);
    expect(facts({ allergensNamed: all, gap: "Some blanks are not reliable." })).toEqual(["Allergen guide"]);
  });
  it("shows copied wording only while it is still on the page", () => {
    const words = { crossContact: "shared fryer", cardQuote: "Please tell us." };
    expect(facts(words)).toEqual(["Allergen guide"]);
    expect(facts(words, { wordingFound: ["crossContact"] })).toContain("Mentions cross-contact");
    const listing = (wordingFound: string[]) => project(inventory({
      brands: [brand({ resources: [{ ...brand().resources[0], ...words }] })],
      observations: [{ ...inventory().observations[0], wordingFound }],
    })).listings[0].resources[0].cardQuote;
    expect([listing([]), listing(["cardQuote"])]).toEqual([undefined, "Please tell us."]);
  });
});

it("writes CSV that a spreadsheet will not run as a formula", () => {
  expect(toCsv([{ ...project(inventory()).listings[0], name: '=HYPERLINK("x")' }])).toContain(`"'=HYPERLINK(""x"")"`);
});
