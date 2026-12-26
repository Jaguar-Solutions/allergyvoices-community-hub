import { afterEach, describe, expect, it, vi } from "vitest";
import { track } from "@/lib/analytics";

const setGtag = (gtag?: unknown) => Object.assign(globalThis, { gtag });
afterEach(() => setGtag(undefined));

describe("track", () => {
  it("does nothing when Google Analytics is missing or throws", () => {
    expect(() => track("mb_form_start")).not.toThrow();
    setGtag(() => { throw new Error("blocked"); });
    expect(() => track("mb_form_sent")).not.toThrow();
  });

  it("sends an event with its allowed parameter", () => {
    const gtag = vi.fn();
    setGtag(gtag);
    track("mb_demo_open", { placement: "hero" });
    track("mb_preview_used");
    expect(gtag.mock.calls).toEqual([
      ["event", "mb_demo_open", { placement: "hero" }],
      ["event", "mb_preview_used", {}],
    ]);
  });

  it("drops anything not on the list, even past the type checker", () => {
    const gtag = vi.fn();
    setGtag(gtag);
    const loose = track as (event: string, params?: object) => void;
    loose("mb_form_error", { kind: "me@example.com", email: "me@example.com" });
    loose("mb_preview_used", { allergen: "Milk" });
    loose("search", { term: "peanut" });
    loose("toString");
    expect(gtag.mock.calls).toEqual([
      ["event", "mb_form_error", {}],
      ["event", "mb_preview_used", {}],
    ]);
  });
});
