import { describe, expect, it } from "vitest";
import { hashId, routeMove } from "@/lib/route-scroll";

describe("routeMove", () => {
  it("starts a followed link at the top", () => {
    expect(routeMove({ first: false, action: "PUSH", hash: "" })).toEqual({ kind: "top" });
    expect(routeMove({ first: false, action: "REPLACE", hash: "" })).toEqual({ kind: "top" });
  });
  it("leaves back and forward to the browser, with or without a hash", () => {
    expect(routeMove({ first: false, action: "POP", hash: "" })).toEqual({ kind: "none" });
    expect(routeMove({ first: false, action: "POP", hash: "#join" })).toEqual({ kind: "none" });
  });
  it("goes to a hash from a link and from a fresh page load", () => {
    expect(routeMove({ first: false, action: "PUSH", hash: "#join" })).toEqual({ kind: "hash", id: "join" });
    expect(routeMove({ first: true, action: "POP", hash: "#join" })).toEqual({ kind: "hash", id: "join" });
  });
  it("does not move a plain page load or a document restored by the browser", () => {
    expect(routeMove({ first: true, action: "POP", hash: "" })).toEqual({ kind: "none" });
    expect(routeMove({ first: true, action: "POP", hash: "#join", restored: true })).toEqual({ kind: "none" });
  });
  it("survives an undecodable hash", () => {
    expect(hashId("#caf%C3%A9")).toBe("café");
    expect(hashId("#100%")).toBe("100%");
  });
});
