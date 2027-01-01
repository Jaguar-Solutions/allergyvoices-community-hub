import { describe, expect, it } from "vitest";

import { getPublishedRecalls } from "@/content/loader";

import {
  detectAllergens,
  detectAllergensInReason,
  isAllergenRecall,
  publicCfiaUrl,
  undeclaredAllergens,
} from "../../../scripts/ingest/shared";

/**
 * The recall page is read by families deciding whether a product is dangerous
 * to them. Two failures matter and they pull in opposite directions: showing a
 * Listeria recall as an allergen recall wastes attention and erodes trust in
 * every other entry, and missing a real undeclared-allergen recall is worse
 * than either.
 *
 * These lock the behaviour that went wrong in production, where every USDA
 * FSIS recall — Listeria, import violations, all of it — was tagged "Egg"
 * because FSIS prints "meat, poultry, or egg product" on every notice.
 */

/** Verbatim from an FSIS notice; the phrase that caused the bug. */
const FSIS_BOILERPLATE =
  "FSIS is the public health agency responsible for ensuring that the nation's commercial supply of meat, poultry, or egg product is safe, wholesome and correctly labeled and packaged.";

describe("isAllergenRecall", () => {
  it("includes recalls the agency calls an allergen problem", () => {
    for (const reason of [
      "Misbranding, Unreported Allergens",
      "Product contains undeclared milk",
      "Undeclared allergen: peanut",
      "Mislabeled — allergen not declared on the label",
      "Failure to declare wheat",
      "Cross-contact with sesame",
    ]) {
      expect(isAllergenRecall(reason), reason).toBe(true);
    }
  });

  it("excludes recalls with no allergen wording", () => {
    for (const reason of [
      "Product Contamination",
      "Listeria monocytogenes contamination",
      "Salmonella contamination",
      "Import Violation",
      "Produced without the benefit of inspection",
      "Foreign material contamination — metal fragments",
      "Product adulteration",
      "",
    ]) {
      expect(isAllergenRecall(reason), reason).toBe(false);
    }
  });
});

describe("the eight scenarios", () => {
  it("1. undeclared egg is included and tagged Egg", () => {
    expect(
      detectAllergensInReason("Misbranding, Unreported Allergens — undeclared egg"),
    ).toEqual(["egg"]);
  });

  it("2. undeclared milk and soy tags both", () => {
    const found = detectAllergensInReason(
      "Product contains undeclared milk and soy",
    );
    expect(found.sort()).toEqual(["milk", "soy"]);
  });

  it("3. Listeria contamination is excluded", () => {
    expect(
      detectAllergensInReason("Chicken salad that may be contaminated with Listeria"),
    ).toEqual([]);
  });

  it("4. import violation is excluded", () => {
    expect(detectAllergensInReason("Import Violation")).toEqual([]);
  });

  it("5. foreign-material contamination is excluded", () => {
    expect(
      detectAllergensInReason("Product Contamination — pieces of hard plastic"),
    ).toEqual([]);
  });

  /** The regression that put "Egg" on every FSIS record. */
  it("6. FSIS boilerplate mentioning egg products tags nothing", () => {
    expect(detectAllergensInReason(FSIS_BOILERPLATE)).toEqual([]);
    expect(isAllergenRecall(FSIS_BOILERPLATE)).toBe(false);
  });

  it("7. misbranding with an undeclared allergen is included", () => {
    expect(
      detectAllergensInReason(
        "Misbranding, Unreported Allergens",
        "Steak burrito containing undeclared wheat",
      ),
    ).toEqual(["wheat"]);
  });

  it("8. an allergen recall naming no allergen yields nothing to tag", () => {
    // Gate passes but nothing is named, so there is no tag to apply — and a
    // recall with no allergen is not shown on an allergen page.
    expect(detectAllergensInReason("Misbranding, Unreported Allergens")).toEqual([]);
  });
});

describe("allergen word boundaries", () => {
  it("does not read eggplant as egg", () => {
    // The old pattern was /\beggs?|albumin\b/ — the alternation bound so the
    // "egg" branch had no trailing boundary.
    expect(detectAllergens("eggplant parmesan")).not.toContain("egg");
  });

  it("still matches egg and albumin", () => {
    expect(detectAllergens("contains undeclared egg")).toContain("egg");
    expect(detectAllergens("dried albumin")).toContain("egg");
  });

  it("prefers shellfish over fish where both could match", () => {
    expect(detectAllergens("undeclared shellfish")).toContain("shellfish");
  });
});

describe("scope", () => {
  /**
   * The core rule: an allergen named anywhere on the page is not the same as
   * an allergen the agency says was the reason.
   */
  it("ignores allergens that appear only outside the reason", () => {
    const reason = "Listeria monocytogenes contamination";
    const productName = "Cheddar cheese and butter croissant";
    expect(detectAllergensInReason(reason, productName)).toEqual([]);
  });

  it("reads the product name when the reason is genuinely allergen-related", () => {
    expect(
      detectAllergensInReason("Undeclared allergen", "Peanut butter cookies"),
    ).toContain("peanut");
  });
});

describe("official source links", () => {
  it("replaces CFIA's internal server name", () => {
    const good = "https://recalls-rappels.canada.ca/en/alert-recall/x";
    expect(publicCfiaUrl("http://rsams-drupal-nginx/en/alert-recall/x")).toBe(good);
    expect(publicCfiaUrl(good)).toBe(good);
    expect(publicCfiaUrl(undefined)).toBe("https://recalls-rappels.canada.ca/en");
  });

  it("every published recall links to an agency's public site", () => {
    const hosts = getPublishedRecalls().map((r) => new URL(r.source_url).hostname);
    expect(hosts.length).toBeGreaterThan(0);
    expect(hosts.filter((h) => !/(^|\.)(fda\.gov|usda\.gov|canada\.ca|food\.gov\.uk)$/.test(h))).toEqual([]);
  });
});

describe("undeclaredAllergens: a product's name is not evidence", () => {
  it("tags only the undeclared allergen", () => {
    for (const [title, expected] of [
      ["Pure Sesame Paste recalled due to undeclared peanut", ["peanut"]],
      ["Nora's brand Mint Chip Non-Dairy Frozen Dessert recalled due to undeclared peanut", ["peanut"]],
      ["Snow Crab Flavoured Surimi Stick recalled due to undeclared egg and soy", ["egg", "soy"]],
      ["Cucina d'Oro brand Pesto recalled due to improperly declared cashew", ["tree-nuts"]],
    ] as const) {
      expect(undeclaredAllergens({ title }), title).toEqual(expected);
    }
  });

  it("reads the risk statement beside the title", () => {
    expect(
      undeclaredAllergens({
        title: "Example recalls Walnut Whip because of undeclared egg",
        reason: "This product contains egg making it a possible health risk for anyone with an allergy to egg.",
      }),
    ).toEqual(["egg"]);
  });

  it("finds the allergen FSIS names only in its summary", () => {
    expect(
      undeclaredAllergens({
        title:
          "FSIS Issues Public Health Alert for Bean, Rice & Cheese Burrito Product That May Contain Turkey Breakfast Burrito Due to Misbranding and an Undeclared Allergen",
        reason: "Misbranding",
        summary: `The product labeled as “bean, rice & cheese burritos” may actually contain a turkey and spinach breakfast burrito that contains egg, a known allergen, which is not declared on the product label. ${FSIS_BOILERPLATE}`,
      }),
    ).toEqual(["egg"]);
  });

  it("does not take the FSIS boilerplate for an egg recall", () => {
    expect(
      undeclaredAllergens({
        title: "Example Foods Recalls Sausage Due to Misbranding and Undeclared Milk",
        reason: "Misbranding, Unreported Allergens",
        summary: `The product contains milk, a known allergen, which is not declared on the product label. ${FSIS_BOILERPLATE}`,
      }),
    ).toEqual(["milk"]);
  });

  it("keeps a recall whose notice names no allergen, using the whole title", () => {
    expect(
      undeclaredAllergens({ title: "Cheese Sticks recalled due to an undeclared allergen" }),
    ).toEqual(["milk"]);
  });

  it("leaves out an antibiotic recall of milk", () => {
    expect(
      undeclaredAllergens({
        title: "Example Dairy recalls Semi-Skimmed Milk because of veterinary medicines",
        reason: "A possible health risk for anyone with an allergy to antibiotics (penicillin).",
      }),
    ).toEqual([]);
  });

  it("never drops a recall for bare misbranding wording", () => {
    const cases: [string, string, string, string[]][] = [
      ["FSIS Issues Public Health Alert for Chicken Nuggets That May Contain Cheese Due to Misbranding", "Misbranding", "The product may contain milk, which is not declared on the product label.", ["milk"]],
      ["Example Foods Recalls Chicken Egg Rolls Containing Shrimp Due to Misbranding", "Misbranding", "The products contain shrimp, which is not declared on the product label.", ["shellfish"]],
      ["FSIS Issues Public Health Alert for Chicken Burrito Product That May Contain Shrimp Due to Mislabeling", "Mislabeling", "", ["shellfish"]],
      ["Example recalls Vegan Bar containing milk", "The product may be a health risk for anyone with an allergy.", "", ["milk"]],
      ["Example recalls Chicken Pie containing fish due to mispacking", "This product contains celery. A risk for anyone with an allergy to celery.", "", ["fish"]],
      ["Example Recalls Sausage That May Contain Milk Due to Misbranding and Undeclared Allergens", "Misbranding", "The product contains egg, a known allergen.", ["milk", "egg"]],
    ];
    for (const [title, reason, summary, expected] of cases) {
      expect(undeclaredAllergens({ title, reason, summary }), title).toEqual(expected);
    }
  });

  it("reads the ways an FSIS summary names allergens", () => {
    const title = "Example Foods Recalls Entrees Due to Misbranding and Undeclared Allergens";
    const cases: [string, string[]][] = [
      ["The product contains milk, a known food allergen, which is not declared.", ["milk"]],
      ["The product contains sesame, an allergen, which is not declared on the label.", ["sesame"]],
      ["The products contain milk, soy, and wheat. These known allergens are not declared on the label.", ["milk", "wheat", "soy"]],
      ["The products contain anchovies (fish), hydrolyzed soy protein, wheat flour, nonfat dry milk, sesame seeds and egg whites, known allergens, which are not declared.", ["fish", "milk", "egg", "sesame", "wheat", "soy"]],
      ["The 12 oz. product contains buttermilk, a known allergen.", ["milk"]],
    ];
    for (const [summary, expected] of cases) {
      const found = undeclaredAllergens({ title, reason: "Misbranding", summary: `${summary} ${FSIS_BOILERPLATE}` });
      expect(found, summary).toEqual(expected);
    }
  });

  it("does not tag the product when the cause is an allergen not tracked here", () => {
    expect(undeclaredAllergens({ title: "Almond Cookies recalled due to undeclared celery" })).toEqual([]);
    expect(undeclaredAllergens({ title: "Milk Chocolate recalled due to undeclared lupin" })).toEqual([]);
  });

  it("covers mustard, sulfites, barley and rye", () => {
    for (const [title, expected] of [
      ["SeaQuest brand Shrimp Ring recalled due to undeclared mustard", ["mustard"]],
      ["Dried Apricots recalled due to undeclared sulphites", ["sulfites"]],
      ["Gluten Free Oat Flour recalled due to undeclared barley", ["barley"]],
      ["Example Crackers recalled due to undeclared rye and wheat", ["wheat", "rye"]],
    ] as const) {
      expect(undeclaredAllergens({ title }), title).toEqual(expected);
    }
    expect(detectAllergens("undeclared sulfur dioxide")).toEqual(["sulfites"]);
    expect(detectAllergens("undeclared sulphiting agents")).toEqual(["sulfites"]);
    expect(undeclaredAllergens({ title: "Milk not declared on Brand X cookies containing nuts" })).toEqual(["tree-nuts", "milk"]);
    expect(detectAllergens("undeclared sodium metabisulfite")).toEqual(["sulfites"]);
    expect(detectAllergens("undeclared ryegrass")).toEqual([]);
  });

  it("recognises plurals and group words", () => {
    expect(detectAllergens("undeclared soybeans")).toEqual(["soy"]);
    expect(detectAllergens("undeclared crustaceans")).toEqual(["shellfish"]);
    expect(detectAllergens("undeclared nuts")).toEqual(["tree-nuts"]);
    expect(detectAllergens("undeclared peanuts")).toEqual(["peanut"]);
  });
});
