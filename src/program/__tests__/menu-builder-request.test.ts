import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHandler } from "../../../supabase/functions/menu-builder-request/handler";
import { confirmationText, formatRequest } from "../../../supabase/functions/menu-builder-request/request";

const lead = {
  restaurant: "Corner Cafe", city: "Cary, NC", contact: "Jamie",
  email: "jamie@example.com", elapsedMs: 5000,
};

describe("MenuBuilder setup requests", () => {
  it("accepts a request without a PDF or phone and ignores unrecognized fields", () => {
    expect(formatRequest({ ...lead, to: "other@example.com" })).toEqual({
      restaurant: "Corner Cafe",
      contact: "Jamie",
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
  it("adds campaign attribution as a line", () => {
    expect(formatRequest({ ...lead, source: " utm_source=x; utm_campaign=y " })?.text)
      .toMatch(/\nsource: utm_source=x; utm_campaign=y$/);
    expect(formatRequest({ ...lead, source: "x".repeat(200) })?.text).toContain("x".repeat(200));
  });
  it.each([["a\nb"], ["a\rb"], ["a\u2028b"], ["a\u0000b"], ["x".repeat(201)], [" "], [42], [null], [{}]])(
    "ignores an unusable source %j instead of refusing", source => {
      expect(formatRequest({ ...lead, source })).toEqual(formatRequest(lead));
    });
});

const CONFIRMATION = `Hi Jamie,

Thanks for your interest in MenuBuilder for Corner Cafe. A member of our team will reply by email.

To help us get started, reply with your menu as a PDF, photo or link.

Setup is free, and so are your first 60 days. No credit card needed.

If you didn't ask for this, you can ignore this email.

AllergyVoices
https://allergyvoices.com/menu-builder`;

describe("MenuBuilder confirmation text", () => {
  it.each([
    "Jamie", "José Ñandú", "J.R. Smith", "Dr. O'Neil", "Mary-Jane", "李小龙", "Zoë",
  ])("greets %s by name", contact => {
    expect(confirmationText({ contact, restaurant: "Corner Cafe" })).toBe(CONFIRMATION.replace("Jamie", contact));
  });
  it.each([
    "P.F. Chang's", "Café Olé", "Cafe @ Main", "Bar 24/7", "Route 66 Diner 1950", "Studio 54", "No.1 Kitchen", "Joe's Co.", "Salt & Pepper: A Bistro",
  ])("names the restaurant %s", restaurant => {
    expect(confirmationText({ contact: "Jamie", restaurant })).toBe(CONFIRMATION.replace("Corner Cafe", restaurant));
  });
  it.each([
    "https://spam.test/x", "HTTP://SPAM", "www.spam", "spam.com", "Win now SPAM.CO/prize", "spam .com",
    "//spam", "mailto:me", "me@spam.test", "me@spam", "192.0.2.7/x", "пример.рф", "उदाहरण.भारत", "xn--e1a.xn--p1ai",
    "spam．com", "spam。com", "me＠spam", "spam\u200b.com", "spam.\u200bcom", "spam.c\u00adom",
    "Call 1-800-555-0199", "Win! +1 (800) 555 0199", "text 555.0199", "5 5 5 0 1 9 9", "８００５５５０１９９",
    "moc.maps\u202e", "a\u2028b", "a\u0085b", "a\tb",
  ])("uses neutral wording instead of %j", name => {
    expect(confirmationText({ contact: name, restaurant: name }))
      .toBe(CONFIRMATION.replace("Hi Jamie,", "Hi,").replace("Corner Cafe", "your restaurant"));
  });
  it("replaces only the name that has the link", () => {
    expect(confirmationText({ contact: "spam.com", restaurant: "Corner Cafe" })).toBe(CONFIRMATION.replace("Hi Jamie,", "Hi,"));
    expect(confirmationText({ contact: "Jamie", restaurant: "spam.com" })).toBe(CONFIRMATION.replace("Corner Cafe", "your restaurant"));
  });
  it("makes no claim we cannot keep", () => {
    expect(CONFIRMATION).not.toMatch(/safe|verified|guaranteed|certified|hour|today|tomorrow|soon|business day/i);
  });
});

describe("MenuBuilder confirmation email", () => {
  type Send = () => Promise<Response>;
  const accepted: Send = async () => Response.json({ id: "email-1" });
  const settings: Record<string, string> = {
    RESEND_API_KEY: "key", PROGRAM_ADMIN_EMAIL: "team@example.com", PROGRAM_FROM_EMAIL: "Program <from@example.com>",
  };
  /** Answers the first email with the first reply, the second with the second. No real email is sent. */
  function setup(replies: Send[] = [accepted, accepted], env = settings, allowed = true) {
    const queue = [...replies];
    const send = vi.fn(async (..._args: Parameters<typeof fetch>) => {
      const next = queue.shift();
      if (!next) throw new Error("unexpected email");
      return next();
    });
    const limit = vi.fn(async () => ({ allowed, retryAfter: allowed ? 0 : 90 }));
    const handle = createHandler({ env: key => env[key], fetch: send, limit });
    const submit = async (fields: object = {}) => {
      const response = await handle(new Request("https://fn.test/", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...lead, ...fields }),
      }));
      return { status: response.status, body: await response.json() };
    };
    return { submit, limit, send, emails: () => send.mock.calls.map(([, init]) => JSON.parse(String(init!.body))) };
  }
  const logged = () => vi.mocked(console.error).mock.calls.flat().map(String).join(" ");

  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); });

  it("follows the team email with one plain text confirmation, counted as one request", async () => {
    const { submit, emails, limit } = setup();
    expect(await submit({ city: "Secret City", phone: "555-0123", menu: "spam.example", source: "utm_source=x" }))
      .toEqual({ status: 200, body: { ok: true, confirmationSent: true } });
    expect(emails()).toHaveLength(2);
    expect(emails()[0]).toMatchObject({ to: ["team@example.com"], reply_to: "jamie@example.com" });
    // The whole message, so no other form value and no HTML can slip in.
    expect(emails()[1]).toEqual({
      from: "Program <from@example.com>",
      to: ["jamie@example.com"],
      reply_to: "info@allergyvoices.com",
      subject: "We received your MenuBuilder request",
      text: CONFIRMATION,
    });
    expect(limit).toHaveBeenCalledTimes(1);
    expect(console.error).not.toHaveBeenCalled();
  });
  it.each<[string, Send]>([
    ["is refused", async () => new Response("cannot send to jamie@example.com", { status: 422 })],
    ["gets no id", async () => Response.json({})],
    ["gets an unreadable reply", async () => new Response("jamie@example.com")],
    ["cannot be delivered to the service", async () => { throw new Error("jamie@example.com is unreachable"); }],
  ])("still succeeds when the confirmation %s, and logs no personal details", async (_name, reply) => {
    const { submit, emails } = setup([accepted, reply]);
    expect(await submit()).toEqual({ status: 200, body: { ok: true, confirmationSent: false } });
    expect(emails()).toHaveLength(2);
    expect(logged()).toContain("confirmation not sent");
    expect(logged()).not.toMatch(/jamie|corner|cary/i);
  });
  it.each<[string, Send]>([
    ["is refused", async () => new Response("no", { status: 422 })],
    ["gets no id", async () => Response.json({})],
    ["cannot be delivered to the service", async () => { throw new Error("down"); }],
  ])("reports the error and sends no confirmation when the team email %s", async (_name, reply) => {
    const { submit, emails } = setup([reply, accepted]);
    expect(await submit()).toEqual({ status: 502, body: { ok: false } });
    expect(emails()).toHaveLength(1);
    expect(emails()[0].to).toEqual(["team@example.com"]);
  });
  it("sends neither email over the rate limit", async () => {
    const { submit, emails } = setup(undefined, settings, false);
    const reply = await submit();
    expect(reply).toMatchObject({ status: 429, body: { ok: false } });
    expect(reply.body).not.toHaveProperty("confirmationSent");
    expect(emails()).toHaveLength(0);
  });
  it("sends neither email when email is suppressed", async () => {
    const { submit, emails, limit } = setup(undefined, { ...settings, PROGRAM_SUPPRESS_EMAIL: "1" });
    expect(await submit()).toEqual({ status: 503, body: { ok: false } });
    expect(emails()).toHaveLength(0);
    expect(limit).not.toHaveBeenCalled();
  });
  it.each([
    "Visit-spam.com<jamie@example.com>", '"Win:spam.com"<jamie@example.com>', "<jamie@example.com>",
    "Win\u2800at\u2800https://spam.com<jamie@example.com>", "spam.com,jamie@example.com", "jamie@example.com,spam.com",
    "spam\u200b.com;jamie@example.com",
  ])("does not send a confirmation to %j, which is more than an address", async email => {
    const { submit, emails } = setup();
    expect(await submit({ email })).toEqual({ status: 200, body: { ok: true, confirmationSent: false } });
    expect(emails()).toHaveLength(1);
    expect(logged()).not.toMatch(/jamie|spam/i);
  });
  it.each(["o'neil+menu@mail.example.co.uk", "first_last-1@example.com", "info@café.example"])(
    "sends a confirmation to %s", async email => {
      const { submit, emails } = setup();
      expect((await submit({ email })).body.confirmationSent).toBe(true);
      expect(emails()[1].to).toEqual([email]);
    });
  it("gives up on a confirmation that hangs, and still succeeds", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms =>
      ms === 5000 ? AbortSignal.abort(new DOMException("slow", "TimeoutError")) : new AbortController().signal);
    const { submit, send } = setup([accepted, () => {
      const { signal } = send.mock.calls[1][1]!;
      return new Promise<Response>((_resolve, reject) => { if (signal?.aborted) reject(signal.reason); });
    }]);
    expect(await submit()).toEqual({ status: 200, body: { ok: true, confirmationSent: false } });
    expect(timeout).toHaveBeenCalledWith(5000);
  });
  it("keeps links in names out of the confirmation, but not from the team", async () => {
    const { submit, emails } = setup();
    expect((await submit({ contact: "Win at spam.example", restaurant: "https://spam.example/x" })).status).toBe(200);
    expect(emails()[0].text).toContain("https://spam.example/x");
    expect(JSON.stringify(emails()[1])).not.toContain("spam");
    expect(emails()[1].text).toMatch(/^Hi,\n\nThanks for your interest in MenuBuilder for your restaurant\. /);
  });
});
