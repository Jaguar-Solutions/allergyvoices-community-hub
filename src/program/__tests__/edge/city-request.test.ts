import { describe, expect, it } from "vitest";
import { tooLongMessage } from "../../../../supabase/functions/city-request/fields";

describe("city request text lengths", () => {
  it.each([
    [{ name: "x".repeat(121) }, /name.*120/i],
    [{ city: "x".repeat(121) }, /city.*120/i],
    [{ message: "x".repeat(2001) }, /message.*2000/i],
  ])("explains what is too long", (fields, expected) => {
    expect(tooLongMessage(fields)).toMatch(expected);
  });
  it("accepts text at the limit, ignoring surrounding spaces", () => {
    expect(tooLongMessage({
      name: ` ${"x".repeat(120)} `, city: "x".repeat(120), message: "x".repeat(2000),
    })).toBeNull();
  });
  it("leaves blank, absent and non-text values to the existing handling", () => {
    expect(tooLongMessage({ name: " ".repeat(500), city: 42, message: null })).toBeNull();
    expect(tooLongMessage({})).toBeNull();
  });
});
