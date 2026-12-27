/**
 * Loads the real index.ts of each public form function, with Deno and the
 * network replaced, to check what it asks the database and email service for.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";

vi.mock("https://esm.sh/@supabase/supabase-js@2.45.0", async () => await import("@supabase/supabase-js"));

const ID = "2222abcd-2222-4222-8222-222222222222";
const env: Record<string, string> = {
  SUPABASE_URL: "https://project.test", SUPABASE_SERVICE_ROLE_KEY: "service-secret",
  RESEND_API_KEY: "key", PROGRAM_ADMIN_EMAIL: "team@example.com",
};
interface Call { method: string; url: URL; table: string; body: Record<string, unknown> | null }
type Reply = [body: unknown, status?: number];

async function load(name: string, answer: (call: Call) => Reply | undefined) {
  const calls: Call[] = [];
  let handler!: (req: Request) => Promise<Response>;
  vi.stubGlobal("Deno", {
    env: { get: (key: string) => env[key] },
    serve: (h: typeof handler) => { handler = h; },
  });
  vi.stubGlobal("fetch", async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const call: Call = {
      url, method: init.method ?? "GET",
      table: url.host === "api.resend.com" ? "email" : url.pathname.split("/").pop()!,
      body: init.body ? JSON.parse(String(init.body)) : null,
    };
    calls.push(call);
    const [body, status = 200] = answer(call) ??
      (call.table === "check_form_rate_limit" ? [[{ allowed: true, retry_after: 0 }]]
        : call.table === "email" ? [{ id: "email-1" }]
        : call.method === "GET" ? [[]] : [null, 201]);
    return new Response(body === null ? null : JSON.stringify(body), {
      status, headers: { "Content-Type": "application/json" },
    });
  });
  vi.resetModules();
  // A computed path: these files are Deno code, outside this project's types.
  const path = fileURLToPath(new URL(`../../../../supabase/functions/${name}/index.ts`, import.meta.url));
  await import(/* @vite-ignore */ path);
  const post = async (body: object) => {
    const response = await handler(new Request("https://fn.test/", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" },
      body: JSON.stringify(body),
    }));
    return { status: response.status, body: await response.json() };
  };
  return { calls, post, writes: () => calls.filter((c) => c.method !== "GET" && !["email", "check_form_rate_limit"].includes(c.table)) };
}

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const survey = {
  elapsedMs: 60000,
  restaurant: { name: "50%_Cafe", city: "Cary", state: "NC" },
  contact: { manager_email: "owner@example.com" },
  answers: { publish_consent: "yes" },
};
const listing = {
  id: "listing-1", name: "50%_cafe", city: "Cary", state: "NC", status: "submitted", cuisine: [],
  published_at: null, published_submission_id: null, publish_consent: "yes", created_at: "2026-01-01",
};

describe("restaurant-submit", () => {
  it("escapes the name in the lookup and stores a new listing", async () => {
    const fn = await load("restaurant-submit", (c) =>
      c.table === "restaurants" && c.method === "POST" ? [{ id: "listing-new" }, 201] : undefined);
    expect((await fn.post(survey)).status).toBe(200);
    const lookup = fn.calls.find((c) => c.table === "restaurants")!;
    expect(lookup.url.searchParams.get("name")).toBe("ilike.50\\%\\_Cafe");
    expect(fn.writes().map((c) => c.table)).toEqual([
      "restaurants", "restaurant_contacts", "restaurant_submissions", "restaurant_events",
    ]);
    expect(fn.calls.filter((c) => c.table === "email")).toHaveLength(2);
  });
  it("guards the update against a listing published in the meantime", async () => {
    const fn = await load("restaurant-submit", (c) =>
      c.table === "restaurants" ? [c.method === "GET" ? [listing] : []]
        : c.table === "restaurant_contacts" ? [[{ manager_email: "Owner@example.com" }]] : undefined);
    expect((await fn.post(survey)).status).toBe(200);
    const update = fn.calls.find((c) => c.method === "PATCH")!;
    expect(Object.fromEntries(update.url.searchParams)).toMatchObject({
      id: "eq.listing-1", status: "neq.published", published_at: "is.null", published_submission_id: "is.null",
    });
    expect(fn.writes().map((c) => c.table)).toEqual(["restaurants", "restaurant_events"]);
  });
  it("only adds an event when the email differs", async () => {
    const fn = await load("restaurant-submit", (c) =>
      c.table === "restaurants" ? [[listing]]
        : c.table === "restaurant_contacts" ? [[{ manager_email: "real@example.com" }]] : undefined);
    const reply = await fn.post(survey);
    expect(reply.body).toEqual({ ok: true, id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(fn.writes().map((c) => `${c.method} ${c.table}`)).toEqual(["POST restaurant_events"]);
    expect(fn.writes()[0].body).toMatchObject({
      event_type: "resubmission_held", payload: { submission_id: reply.body.id, answers: survey.answers },
    });
  });
  it("recognises a replay of a held submission", async () => {
    const fn = await load("restaurant-submit", (c) =>
      c.table === "restaurant_events" ? [[{ payload: { submission_id: "receipt-9" } }]] : undefined);
    expect(await fn.post({ ...survey, clientSubmissionId: ID })).toEqual({ status: 200, body: { ok: true, id: "receipt-9" } });
    expect(Object.fromEntries(fn.calls.find((c) => c.table === "restaurant_events")!.url.searchParams)).toMatchObject({
      event_type: "eq.resubmission_held", "payload->>client_submission_id": `eq.${ID}`,
    });
    expect(fn.calls.every((c) => c.method === "GET")).toBe(true);
  });
  it("still stores surveys when the limiter is not installed", async () => {
    const fn = await load("restaurant-submit", (c) =>
      c.table === "check_form_rate_limit" ? [{ code: "PGRST202" }, 404]
        : c.table === "restaurants" && c.method === "POST" ? [{ id: "listing-new" }, 201] : undefined);
    expect((await fn.post(survey)).status).toBe(200);
  });
});

describe("restaurant-interests", () => {
  const choice = { restaurantId: ID, wants_updates: true };
  it("resolves a submission id to its listing", async () => {
    const fn = await load("restaurant-interests", (c) =>
      c.method !== "GET" ? undefined
        : c.table === "restaurant_submissions" ? [[{ restaurant_id: "listing-1" }]]
        : c.table === "restaurants" ? [[{ id: "listing-1" }]] : undefined);
    expect(await fn.post(choice)).toEqual({ status: 200, body: { ok: true } });
    // One log entry per submission here too, so repeats cannot bury a held warning.
    expect(fn.writes()[1]).toMatchObject({ table: "restaurant_events", body: { id: ID } });
    expect(fn.writes()[0]).toMatchObject({ table: "restaurant_interests", body: { restaurant_id: "listing-1", wants_updates: true } });
  });
  it("answers the same for a held submission but leaves the listing's choices alone", async () => {
    const fn = await load("restaurant-interests", (c) =>
      c.method !== "GET" ? undefined
        : c.table === "restaurant_events" ? [[{ restaurant_id: "listing-1" }]] : undefined);
    expect(await fn.post(choice)).toEqual({ status: 200, body: { ok: true } });
    expect(fn.writes()).toHaveLength(1);
    // The submission's own id as the event's primary key allows only one.
    expect(fn.writes()[0]).toMatchObject({
      table: "restaurant_events", body: { id: ID, restaurant_id: "listing-1", event_type: "resources_requested_held" },
    });
    expect(fn.calls.find((c) => c.table === "restaurant_events")!.url.searchParams.get("payload->>submission_id")).toBe(`eq.${ID}`);
  });
  it("looks ids up in lower case, as they are stored", async () => {
    const fn = await load("restaurant-interests", () => undefined);
    await fn.post({ ...choice, restaurantId: ID.toUpperCase() });
    expect(fn.calls.find((c) => c.table === "restaurant_events")!.url.searchParams.get("payload->>submission_id")).toBe(`eq.${ID}`);
    const submit = await load("restaurant-submit", () => undefined);
    await submit.post({ ...survey, clientSubmissionId: ID.toUpperCase() });
    expect(submit.calls.find((c) => c.table === "restaurant_events")!.url.searchParams.get("payload->>client_submission_id")).toBe(`eq.${ID}`);
  });
  it("answers the same when a held submission's choices are already recorded", async () => {
    const fn = await load("restaurant-interests", (c) =>
      c.table !== "restaurant_events" ? undefined
        : c.method === "GET" ? [[{ restaurant_id: "listing-1" }]] : [{ code: "23505", message: "duplicate key" }, 409]);
    expect(await fn.post(choice)).toEqual({ status: 200, body: { ok: true } });
  });
  it.each([
    [{ status: "published", published_at: "2026-02-01", published_submission_id: "s" }],
    [{ status: "hidden", published_at: "2026-02-01", published_submission_id: null }],
  ])("writes nothing for the public id of a listing that was ever published %#", async (state) => {
    const fn = await load("restaurant-interests", (c) =>
      c.method === "GET" && c.table === "restaurants" ? [[{ id: ID, ...state }]] : undefined);
    expect(await fn.post(choice)).toEqual({ status: 200, body: { ok: true } });
    expect(fn.writes()).toHaveLength(0);
  });
  it("is rate limited", async () => {
    const fn = await load("restaurant-interests", (c) =>
      c.table === "check_form_rate_limit" ? [[{ allowed: false, retry_after: 60 }]] : undefined);
    expect((await fn.post(choice)).status).toBe(429);
    expect(fn.calls.map((c) => c.body?.p_form)).toEqual(["restaurant-interests"]);
  });
  it("still accepts the id of a never-published listing", async () => {
    const fn = await load("restaurant-interests", (c) =>
      c.method === "GET" && c.table === "restaurants"
        ? [[{ id: ID, status: "submitted", published_at: null, published_submission_id: null }]] : undefined);
    expect((await fn.post(choice)).status).toBe(200);
    expect(fn.writes()[0].body).toMatchObject({ restaurant_id: ID });
  });
});

describe("city-request", () => {
  const request = { kind: "request_city", email: "a@example.com", city: "Cary", elapsedMs: 5000 };
  const stored = (c: Call): Reply | undefined =>
    c.table === "city_requests" ? [{ id: "request-1" }, 201] : undefined;
  it("records and announces a request", async () => {
    const fn = await load("city-request", stored);
    expect(await fn.post(request)).toEqual({
      status: 200, body: { ok: true, id: "request-1", subscribed: false, notified: true },
    });
  });
  it("refuses text that is too long and stores nothing", async () => {
    const fn = await load("city-request", stored);
    const reply = await fn.post({ ...request, message: "x".repeat(2001) });
    expect(reply).toMatchObject({ status: 400, body: { error: expect.stringContaining("2000") } });
    expect(fn.calls).toHaveLength(0);
  });
  it("stops at the limit before storing, subscribing or mailing", async () => {
    const fn = await load("city-request", (c) =>
      c.table === "check_form_rate_limit" ? [[{ allowed: false, retry_after: 60 }]] : stored(c));
    expect((await fn.post({ ...request, wantsUpdates: true })).status).toBe(429);
    expect(fn.calls).toHaveLength(1);
  });
});

describe("menu-builder-request", () => {
  it("counts the attempt once, then sends both emails", async () => {
    const fn = await load("menu-builder-request", () => undefined);
    const reply = await fn.post({
      restaurant: "Corner Cafe", city: "Cary", contact: "Jamie", email: "a@example.com", elapsedMs: 5000,
    });
    expect(reply).toEqual({ status: 200, body: { ok: true, confirmationSent: true } });
    expect(fn.calls.map((c) => c.table)).toEqual(["check_form_rate_limit", "email", "email"]);
  });
});
