import { describe, expect, it, vi } from "vitest";
import {
  checkRateLimit,
  clientAddress,
  hashClient,
  RATE_LIMITS,
  RATE_LIMIT_MESSAGE,
  tooManyRequests,
} from "../../../../supabase/functions/_shared/rate-limit";

const NOW = Date.UTC(2026, 11, 26, 12, 3, 0);
const env = (key: string) =>
  ({ SUPABASE_URL: "https://project.test", SUPABASE_SERVICE_ROLE_KEY: "service-secret" })[key];
const request = (headers: Record<string, string> = {}) =>
  new Request("https://fn.test/", { method: "POST", headers });
const reply = (body: unknown, status = 200) =>
  vi.fn(async (..._args: Parameters<typeof fetch>) => Response.json(body, { status }));

describe("clientAddress", () => {
  it("uses the address Cloudflare saw, not the forwarded list a caller can write", () => {
    expect(
      clientAddress(
        new Headers({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "1.2.3.4, 203.0.113.9" }),
      ),
    ).toBe("203.0.113.9");
    expect(clientAddress(new Headers({ "x-forwarded-for": "1.2.3.4" }))).toBeNull();
  });
  it("groups IPv6 addresses by /64, however they are written", () => {
    const at = (ip: string) => clientAddress(new Headers({ "cf-connecting-ip": ip }));
    expect(at("2001:db8:1:2:aaaa::1")).toBe(at("2001:0DB8:1:2::ffff"));
    expect(at("2001:db8::1")).toBe(at("2001:db8:0:0:5::"));
    expect(at("2001:db8:1:2::1")).not.toBe(at("2001:db8:1:3::1"));
    expect(at("::ffff:203.0.113.9")).toBe("203.0.113.9");
  });
});

describe("hashClient", () => {
  it("is stable in a period and unlinkable across periods, forms and secrets", async () => {
    const base = await hashClient("s", "city-request", 7, "203.0.113.9");
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashClient("s", "city-request", 7, "203.0.113.9")).toBe(base);
    expect(await hashClient("s", "city-request", 8, "203.0.113.9")).not.toBe(base);
    expect(await hashClient("s", "restaurant-submit", 7, "203.0.113.9")).not.toBe(base);
    expect(await hashClient("t", "city-request", 7, "203.0.113.9")).not.toBe(base);
  });
});

describe("checkRateLimit", () => {
  it("asks the database with a hash and never the address", async () => {
    const fetch = reply([{ allowed: true, retry_after: 0 }]);
    const result = await checkRateLimit("city-request", request({ "cf-connecting-ip": "203.0.113.9" }), {
      env, fetch, now: () => NOW,
    });
    expect(result).toEqual({ allowed: true, retryAfter: 0 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://project.test/rest/v1/rpc/check_form_rate_limit");
    expect(String(init!.body)).not.toContain("203.0.113.9");
    expect(JSON.parse(String(init!.body))).toEqual({
      p_form: "city-request",
      p_client_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      p_window_seconds: 600,
      p_max_per_client: 5,
      p_max_total: RATE_LIMITS["city-request"].total,
    });
  });
  it("applies only the overall ceiling when no trustworthy address is present", async () => {
    const fetch = reply([{ allowed: true, retry_after: 0 }]);
    await checkRateLimit("city-request", request({ "x-forwarded-for": "1.2.3.4" }), { env, fetch });
    expect(JSON.parse(String(fetch.mock.calls[0][1]!.body)).p_client_hash).toBeNull();
  });
  it("reports a refusal", async () => {
    const fetch = reply([{ allowed: false, retry_after: 42 }]);
    expect(await checkRateLimit("city-request", request(), { env, fetch }))
      .toEqual({ allowed: false, retryAfter: 42 });
  });
  it("logs, without the address, when the overall ceiling is what refused", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const from = request({ "cf-connecting-ip": "203.0.113.9" });
    await checkRateLimit("city-request", from, { env, fetch: reply([{ allowed: false, retry_after: 9, total_reached: false }]) });
    expect(log).not.toHaveBeenCalled();
    await checkRateLimit("city-request", from, { env, fetch: reply([{ allowed: false, retry_after: 9, total_reached: true }]) });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0].join(" ")).toContain("overall ceiling reached for city-request");
    expect(log.mock.calls[0].join(" ")).not.toContain("203.0.113.9");
    log.mockRestore();
  });
  it.each([
    ["the migration is missing", reply({ code: "PGRST202" }, 404)],
    ["the reply is not understood", reply([])],
    ["the database is unreachable", vi.fn(async () => { throw new Error("down"); })],
  ])("lets the request through and logs when %s", async (_name, fetch) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await checkRateLimit("city-request", request(), { env, fetch })).allowed).toBe(true);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
  it("lets the request through when the function has no database settings", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = reply([]);
    expect((await checkRateLimit("city-request", request(), { env: () => undefined, fetch })).allowed).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    log.mockRestore();
  });
  it("leaves room for a surveyor's queued batch", () => {
    expect(RATE_LIMITS["restaurant-submit"]).toMatchObject({ windowSeconds: 3600, perClient: 40 });
  });
});

describe("tooManyRequests", () => {
  it("answers 429 with Retry-After and a readable message", async () => {
    const response = tooManyRequests(42, { "Access-Control-Allow-Origin": "*" });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(await response.json()).toEqual({ ok: false, error: RATE_LIMIT_MESSAGE });
  });
  it("is not worded like a permanent rejection, which the offline queue would park", () => {
    // The pattern in isPermanentRejection, src/program/sync.ts.
    expect(RATE_LIMIT_MESSAGE).not.toMatch(/required|too large|valid|moment to review/i);
  });
});
