import { describe, expect, it } from "vitest";
import { formatRequest } from "../../../supabase/functions/menu-builder-request/request";

const lead = {
  restaurant: "Corner Cafe", city: "Cary, NC", contact: "Jamie",
  email: "jamie@example.com", elapsedMs: 5000,
};

describe("MenuBuilder setup requests", () => {
  it("accepts a request without a PDF or phone and ignores unrecognized fields", () => {
    expect(formatRequest({ ...lead, to: "other@example.com" })).toEqual({
      restaurant: "Corner Cafe",
      email: "jamie@example.com",
      text: "restaurant: Corner Cafe\ncity: Cary, NC\ncontact: Jamie\nemail: jamie@example.com",
    });
  });
  it("includes an optional phone and menu", () => {
    expect(formatRequest({ ...lead, phone: "555-0123", menu: "example.com" })?.text)
      .toContain("phone: 555-0123\nmenu: example.com");
  });
  it.each([
    { restaurant: " " }, { city: null }, { email: "me@local" }, { contact: "a\nb" },
    { honeypot: "bot" }, { elapsedMs: 42 }, { menu: "x".repeat(501) },
  ])("rejects invalid requests %j", fields => {
    expect(formatRequest({ ...lead, ...fields })).toBeNull();
  });
});
