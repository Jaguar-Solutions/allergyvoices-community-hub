import { readdirSync, readFileSync } from "node:fs";
import yaml from "js-yaml";
import { describe, expect, it } from "vitest";
import { FDA_ENFORCEMENT_REPORTS, fdaRecallNumber, officialSource } from "@/content/recall-source";
import type { RecallAlert } from "@/content/schemas";
import { toDraft } from "../../../scripts/ingest/openfda-recalls";

const record = {
  recall_number: "H-0211-2027",
  reason_for_recall: "Undeclared sesame",
  product_description: "Caramel Popcorn Base, 50 lb",
  recall_initiation_date: "20270115",
};

describe("officialSource", () => {
  it("sends openFDA records to a page people can read, with the number", () => {
    expect(officialSource({
      source_url: "https://api.fda.gov/food/enforcement.json?search=recall_number:%22H-0211-2027%22",
      agency_recall_id: "H-0211-2027",
    })).toEqual({ url: FDA_ENFORCEMENT_REPORTS, label: "Look it up at FDA", lookUp: "H-0211-2027" });
  });

  it("leaves other agencies' links alone", () => {
    const source_url = "https://recalls-rappels.canada.ca/en/alert-recall/x";
    expect(officialSource({ source_url, agency_recall_id: "81234" })).toEqual({ url: source_url, label: "Official source" });
  });

  it("never offers a placeholder as a recall number", () => {
    expect(fdaRecallNumber("N/A")).toBeUndefined();
    expect(fdaRecallNumber(undefined)).toBeUndefined();
  });

  it("covers every recall file we publish", () => {
    const dir = "content/recalls";
    for (const file of readdirSync(dir)) {
      const recall = yaml.load(/^---\n([\s\S]*?)\n---/.exec(readFileSync(`${dir}/${file}`, "utf8"))![1]) as RecallAlert;
      expect(officialSource(recall).url, file).not.toContain("api.fda.gov");
    }
  });
});

describe("openFDA drafts", () => {
  it("store the readable page and keep the recall number that prevents duplicates", () => {
    const draft = toDraft(record)!;
    expect(draft.source_url).toBe(FDA_ENFORCEMENT_REPORTS);
    expect(draft.agency_recall_id).toBe("H-0211-2027");
    expect(officialSource(draft).lookUp).toBe("H-0211-2027");
  });

  it("do not treat every unnumbered recall as the same one", () => {
    expect(toDraft({ ...record, recall_number: "N/A" })!.agency_recall_id).toBeUndefined();
  });
});
