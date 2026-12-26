import { describe, expect, it } from "vitest";
import { readCampaign } from "@/lib/campaign";

describe("readCampaign", () => {
  it("keeps the four labels in a fixed order and ignores everything else", () => {
    expect(readCampaign("?gclid=abc&utm_campaign=spring_26&utm_source=postcard&utm_term=x&email=a@b.co"))
      .toBe("utm_source=postcard; utm_campaign=spring_26");
  });
  it("is empty without labels", () => {
    expect(readCampaign("")).toBe("");
    expect(readCampaign("?utm_source=%20&utm_medium=")).toBe("");
  });
  it("stays on one line and cannot forge another label", () => {
    expect(readCampaign("?utm_source=a%0Ab%3B%20utm_medium%3Dc")).toBe("utm_source=ab utm_mediumc");
    expect(readCampaign("?utm_source=me%40example.com")).toBe("utm_source=meexample.com");
  });
  it("fits the 200 characters the setup request accepts", () => {
    const long = "x".repeat(500);
    const all = readCampaign(`?utm_source=${long}&utm_medium=${long}&utm_campaign=${long}&utm_content=${long}`);
    expect(all.split("; ")).toHaveLength(4);
    expect(all.length).toBeLessThanOrEqual(200);
  });
});
