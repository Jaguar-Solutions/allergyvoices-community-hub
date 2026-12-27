import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHandler } from "../../../../supabase/functions/menu-builder-request/handler";

const lead = {
  restaurant: "Corner Cafe", city: "Cary, NC", contact: "Jamie",
  email: "jamie@example.com", elapsedMs: 5000,
};
const settings: Record<string, string> = { RESEND_API_KEY: "key", PROGRAM_ADMIN_EMAIL: "team@example.com" };

function setup(options: { env?: Record<string, string>; send?: () => Promise<Response>; limit?: { allowed: boolean; retryAfter: number } } = {}) {
  const env = options.env ?? settings;
  const send = vi.fn(async (..._args: Parameters<typeof fetch>) =>
    options.send ? options.send() : Response.json({ id: "email-1" }));
  const limit = vi.fn(async (_req: Request) => options.limit ?? { allowed: true, retryAfter: 0 });
  return { send, limit, handle: createHandler({ env: (key) => env[key], fetch: send, limit }) };
}
const post = (body: unknown = lead, type = "application/json") =>
  new Request("https://fn.test/", {
    method: "POST",
    headers: { "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe("menu-builder-request handler", () => {
  it("sends the request to the team and answers 200", async () => {
    const { handle, send } = setup();
    const response = await handle(post());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, confirmationSent: true });
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const [url, init] = send.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(String(init!.body))).toMatchObject({
      from: "Allergy Voices <info@allergyvoices.com>",
      to: ["team@example.com"],
      reply_to: "jamie@example.com",
      subject: "MenuBuilder setup request: Corner Cafe",
    });
  });
  it("answers a preflight without sending", async () => {
    const { handle, send } = setup();
    expect((await handle(new Request("https://fn.test/", { method: "OPTIONS" }))).status).toBe(200);
    expect(send).not.toHaveBeenCalled();
  });
  it.each([
    ["the wrong method", new Request("https://fn.test/"), 405],
    ["another content type", post(lead, "text/plain"), 415],
    ["an oversized body", post({ ...lead, extra: "x".repeat(4096) }), 413],
    ["malformed JSON", post("{"), 400],
    ["a filled honeypot", post({ ...lead, honeypot: "bot" }), 400],
    ["missing details", post({ ...lead, city: "" }), 400],
  ])("refuses %s without counting or sending", async (_name, request, status) => {
    const { handle, send, limit } = setup();
    const response = await handle(request);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ ok: false });
    expect(send).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
  });
  it.each([
    ["the key is missing", {}],
    ["email is suppressed", { ...settings, PROGRAM_SUPPRESS_EMAIL: "1" }],
  ])("answers 503 when %s", async (_name, env) => {
    const { handle, send } = setup({ env });
    expect((await handle(post())).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });
  it.each([
    ["refuses", async () => new Response("no", { status: 422 })],
    ["returns no id", async () => Response.json({})],
    ["is unreachable", async () => { throw new Error("down"); }],
  ])("answers 502 when the email service %s", async (_name, send) => {
    expect((await setup({ send }).handle(post())).status).toBe(502);
  });
  it("answers 429 with Retry-After over the limit and sends nothing", async () => {
    const { handle, send } = setup({ limit: { allowed: false, retryAfter: 90 } });
    const response = await handle(post());
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("90");
    expect((await response.json()).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});
