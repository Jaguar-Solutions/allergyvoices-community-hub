import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createHandler,
  type Listing,
  type Store,
} from "../../../../supabase/functions/restaurant-submit/handler";
import { likePattern, sameText } from "../../../../supabase/functions/restaurant-submit/match";

const CLIENT_ID = "11111111-1111-4111-8111-111111111111";

const stored: Listing = {
  id: "listing-1", name: "Corner Cafe", city: "Cary", state: "NC", status: "submitted",
  published_at: null, published_submission_id: null, publish_consent: "yes",
  address_line1: "1 Main St", address_line2: null, postal_code: "27511",
  listing_source: "self_submitted",
  website: "https://corner.example", phone: "555-0100", cuisine: ["American"],
  created_at: "2026-01-01T00:00:00Z",
};
const published: Partial<Listing> = {
  status: "published", published_at: "2026-02-01T00:00:00Z", published_submission_id: "sub-0",
};

const payload = (changes: { restaurant?: object; contact?: object; answers?: object; [key: string]: unknown } = {}) => ({
  elapsedMs: 60000,
  ...changes,
  restaurant: {
    name: "Corner Cafe", city: "Cary", state: "nc", address_line1: "99 Other Rd",
    website: "evil.example", phone: "555-6666", cuisine: ["Thai"], ...changes.restaurant,
  },
  contact: { manager_name: "Mallory", manager_email: "mallory@example.com", position: "Owner", ...changes.contact },
  answers: { publish_consent: "yes", ...changes.answers },
});

function setup(options: {
  listings?: Listing[];
  email?: string | null;
  replayed?: string;
  updateLands?: boolean;
  limit?: { allowed: boolean; retryAfter: number };
  admin?: string;
  version?: number;
} = {}) {
  const store = {
    findReplay: vi.fn(async () => options.replayed ?? null),
    findListings: vi.fn(async () => options.listings ?? []),
    primaryEmail: vi.fn(async () => options.email === undefined ? "owner@corner.example" : options.email),
    updateUnpublished: vi.fn(async () => options.updateLands ?? true),
    createListing: vi.fn(async () => "listing-new"),
    saveContact: vi.fn(async () => {}),
    nextVersion: vi.fn(async () => options.version ?? 2),
    addSubmission: vi.fn(async () => {}),
    addEvent: vi.fn(async () => {}),
  } satisfies Store;
  const sendEmail = vi.fn(async (_to: string, _subject: string, _html: string) => {});
  const limit = vi.fn(async (_req: Request) => options.limit ?? { allowed: true, retryAfter: 0 });
  const handle = createHandler({
    store: () => store, sendEmail, limit,
    adminEmail: "admin" in options ? options.admin : "team@example.com",
    newId: () => "receipt-1",
  });
  const submit = async (body: object = payload()) => {
    const response = await handle(new Request("https://fn.test/", { method: "POST", body: JSON.stringify(body) }));
    return { status: response.status, headers: response.headers, body: await response.json() };
  };
  const mailTo = (to: string) => sendEmail.mock.calls.find((call) => call[0] === to);
  return { store, sendEmail, limit, submit, mailTo };
}

/** The admin screens treat the newest version as the restaurant's answers, so
 *  held answers must never become one. */
function expectUntouched(store: ReturnType<typeof setup>["store"]) {
  expect(store.addSubmission).not.toHaveBeenCalled();
  expect(store.updateUnpublished).not.toHaveBeenCalled();
  expect(store.saveContact).not.toHaveBeenCalled();
  expect(store.createListing).not.toHaveBeenCalled();
}

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe("matching names", () => {
  it("treats wildcard characters as text", () => {
    expect(likePattern("100%_a\\b")).toBe("100\\%\\_a\\\\b");
    // PostgREST turns * into %, and offers no escape: match one character, then compare exactly.
    expect(likePattern("Wok*")).toBe("Wok_");
  });
  it("compares whole values without regard to case", () => {
    expect(sameText("CORNER cafe", "Corner Cafe ")).toBe(true);
    expect(sameText("Corner%", "Corner Cafe")).toBe(false);
  });
  it("does not accept a listing that only matched as a pattern", async () => {
    const { store, submit } = setup({ listings: [stored] });
    await submit(payload({ restaurant: { name: "Corner*Cafe" } }));
    expect(store.createListing).toHaveBeenCalled();
    expect(store.updateUnpublished).not.toHaveBeenCalled();
  });
});

describe("a first submission", () => {
  it("creates the listing, contact, version and event", async () => {
    const { store, submit, mailTo } = setup();
    expect((await submit()).status).toBe(200);
    expect(store.createListing).toHaveBeenCalledWith(expect.objectContaining({
      name: "Corner Cafe", state: "NC", status: "submitted", website: "https://evil.example",
      publish_consent: "yes", listing_source: "self_submitted",
    }));
    expect(store.saveContact).toHaveBeenCalledWith("listing-new", expect.objectContaining({ manager_email: "mallory@example.com" }));
    expect(store.addSubmission).toHaveBeenCalledWith(expect.objectContaining({ id: "receipt-1", restaurant_id: "listing-new" }));
    expect(store.addEvent).toHaveBeenCalledWith("listing-new", expect.objectContaining({ event_type: "submitted" }));
    expect(mailTo("team@example.com")![1]).toBe("New restaurant submission: Corner Cafe");
  });
  it("treats missing consent as no", async () => {
    const { store, submit } = setup();
    await submit(payload({ answers: { publish_consent: undefined } }));
    expect(store.createListing).toHaveBeenCalledWith(expect.objectContaining({ publish_consent: "no" }));
  });
});

describe("a resubmission from the contact on file, never published", () => {
  it("updates the listing and contact", async () => {
    const { store, submit } = setup({ listings: [stored], email: "Owner@Corner.example " });
    await submit(payload({ contact: { manager_email: " owner@corner.EXAMPLE" }, answers: { publish_consent: "no" } }));
    expect(store.updateUnpublished).toHaveBeenCalledWith("listing-1", expect.objectContaining({
      address_line1: "99 Other Rd", publish_consent: "no", status: "submitted",
    }));
    expect(store.saveContact).toHaveBeenCalled();
    expect(store.addEvent).toHaveBeenCalledWith("listing-1", expect.objectContaining({ event_type: "resubmitted" }));
  });
  it("is held when the listing was published in the meantime", async () => {
    const { store, submit } = setup({ listings: [stored], updateLands: false });
    await submit(payload({ contact: { manager_email: "owner@corner.example" } }));
    expect(store.saveContact).not.toHaveBeenCalled();
    expect(store.addSubmission).not.toHaveBeenCalled();
    expect(store.addEvent).toHaveBeenCalledWith("listing-1", expect.objectContaining({ event_type: "resubmission_held" }));
  });
});

describe("any other resubmission", () => {
  it.each<[string, Partial<Listing>, string | null, string]>([
    ["a different email", {}, "owner@corner.example", "mallory@example.com"],
    ["no contact on file", {}, null, "mallory@example.com"],
    ["a published listing", published, "owner@corner.example", "owner@corner.example"],
    ["a hidden, once published listing", { ...published, status: "hidden" }, "owner@corner.example", "owner@corner.example"],
  ])("with %s changes nothing but keeps the answers in the event", async (_name, state, email, submitted) => {
    const { store, submit, mailTo } = setup({ listings: [{ ...stored, ...state }], email });
    await submit(payload({ contact: { manager_email: submitted }, clientSubmissionId: CLIENT_ID }));
    expectUntouched(store);
    expect(store.addEvent).toHaveBeenCalledTimes(1);
    expect(store.addEvent).toHaveBeenCalledWith("listing-1", expect.objectContaining({
      event_type: "resubmission_held",
      note: expect.stringContaining("NOT applied"),
      payload: expect.objectContaining({
        submission_id: "receipt-1", client_submission_id: CLIENT_ID,
        answers: { publish_consent: "yes" }, schema_version: 2,
      }),
    }));
    const [, subject, html] = mailTo("team@example.com")!;
    expect(subject).toContain("NOT applied");
    for (const text of ["99 Other Rd", "1 Main St", "555-6666", submitted, "Mallory", "receipt-1"]) expect(html).toContain(text);
  });
  it.each([["published", published], ["never published", {}]])(
    "flags withdrawn consent prominently without applying it (%s)", async (_name, state) => {
    const { store, submit, mailTo } = setup({ listings: [{ ...stored, ...state }] });
    await submit(payload({ answers: { publish_consent: "no" } }));
    expectUntouched(store);
    expect(mailTo("team@example.com")![1]).toMatch(/^ACTION NEEDED: asks not to be published/);
    expect(store.addEvent).toHaveBeenCalledWith("listing-1", expect.objectContaining({
      note: expect.stringContaining("NOT to be published"),
    }));
  });
  it("does not mistake a missing consent answer for a withdrawal", async () => {
    const { submit, mailTo } = setup({ listings: [{ ...stored, ...published }] });
    await submit(payload({ answers: { publish_consent: undefined } }));
    expect(mailTo("team@example.com")![1]).not.toContain("ACTION NEEDED");
  });
  it("prefers a published listing when several match", async () => {
    const { store, submit } = setup({
      listings: [stored, { ...stored, ...published, id: "listing-live", created_at: "2026-05-01T00:00:00Z" }],
    });
    await submit(payload({ contact: { manager_email: "owner@corner.example" } }));
    expectUntouched(store);
    expect(store.addEvent).toHaveBeenCalledWith("listing-live", expect.anything());
  });
  it("reports a failure instead of losing the proposal", async () => {
    const { store, submit } = setup({ listings: [{ ...stored, ...published }] });
    store.addEvent.mockRejectedValueOnce(new Error("down"));
    expect((await submit()).status).toBe(500);
  });
});

describe("a retry after the first attempt failed before the contact was saved", () => {
  const retry = payload({ contact: { manager_email: "first@example.com" } });
  it("completes the listing", async () => {
    const { store, submit, mailTo } = setup({ listings: [stored], email: null, version: 1 });
    await submit(retry);
    expect(store.saveContact).toHaveBeenCalledWith("listing-1", expect.objectContaining({ manager_email: "first@example.com" }));
    expect(store.addSubmission).toHaveBeenCalledWith(expect.objectContaining({ version: 1 }));
    expect(store.addEvent).toHaveBeenCalledWith("listing-1", expect.objectContaining({ event_type: "submitted" }));
    expect(mailTo("team@example.com")![1]).toBe("New restaurant submission: Corner Cafe");
  });
  it.each<[string, Partial<Listing>, number]>([
    ["answers are stored", {}, 2],
    ["an admin entered it", { listing_source: "admin_entered" }, 1],
    ["an admin has worked on it", { status: "in_review" }, 1],
    ["it was published", published, 1],
  ])("is held when %s", async (_name, state, version) => {
    const { store, submit } = setup({ listings: [{ ...stored, ...state }], email: null, version });
    await submit(retry);
    expectUntouched(store);
  });
});

describe("what the public can learn", () => {
  it("answers and thanks identically whether new, updated or held", async () => {
    const cases = [
      setup(),
      setup({ listings: [stored], email: "mallory@example.com" }),
      setup({ listings: [stored] }),
      setup({ listings: [{ ...stored, ...published }] }),
      setup({ replayed: "receipt-1" }),
    ];
    const replies = await Promise.all(cases.map((c) => c.submit(payload({ clientSubmissionId: CLIENT_ID }))));
    for (const reply of replies) {
      expect(reply.status).toBe(200);
      expect(reply.body).toEqual({ ok: true, id: "receipt-1" });
    }
    const thanks = cases.slice(0, 4).map((c) => c.mailTo("mallory@example.com"));
    expect(new Set(thanks.map((mail) => JSON.stringify(mail))).size).toBe(1);
  });
});

describe("offline replay", () => {
  it("stores nothing twice and does not use up attempts", async () => {
    const { store, submit, limit, sendEmail } = setup({ replayed: "receipt-0" });
    expect((await submit(payload({ clientSubmissionId: CLIENT_ID }))).body).toEqual({ ok: true, id: "receipt-0" });
    expectUntouched(store);
    expect(store.addSubmission).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it("keeps the client id with the submission", async () => {
    const { store, submit } = setup();
    await submit(payload({ clientSubmissionId: CLIENT_ID }));
    expect(store.addSubmission).toHaveBeenCalledWith(expect.objectContaining({ client_submission_id: CLIENT_ID }));
  });
});

describe("abuse", () => {
  it("drops overlong cuisine entries", async () => {
    const { store, submit } = setup();
    await submit(payload({ restaurant: { cuisine: ["Thai", "x".repeat(61), " ", 4] } }));
    expect(store.createListing).toHaveBeenCalledWith(expect.objectContaining({ cuisine: ["Thai"] }));
  });
  it("answers 429 over the limit without storing or mailing", async () => {
    const { store, submit, sendEmail } = setup({ limit: { allowed: false, retryAfter: 120 } });
    const reply = await submit();
    expect(reply.status).toBe(429);
    expect(reply.headers.get("Retry-After")).toBe("120");
    expect(store.findListings).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it("escapes everything typed in both emails", async () => {
    const bad = `<a href="https://evil.example">Win</a>`;
    for (const listings of [[], [{ ...stored, name: bad }]]) {
      const { submit, sendEmail } = setup({ listings });
      await submit(payload({ restaurant: { name: bad, address_line1: bad }, contact: { manager_name: bad } }));
      expect(sendEmail).toHaveBeenCalledTimes(2);
      for (const [, , html] of sendEmail.mock.calls) {
        expect(html).not.toContain("<a href");
        expect(html).toContain("&lt;a href=");
      }
    }
  });
  it("keeps line breaks out of subjects, which the email service would refuse", async () => {
    for (const listings of [[], [{ ...stored, name: "Corner\nCafe" }]]) {
      const { submit, mailTo } = setup({ listings });
      await submit(payload({ restaurant: { name: "Corner\nCafe" } }));
      expect(mailTo("team@example.com")![1]).toMatch(/: Corner Cafe$/);
    }
  });
  it("does nothing for a filled honeypot", async () => {
    const { store, submit, sendEmail } = setup();
    expect((await submit(payload({ honeypot: "bot" }))).body).toEqual({ ok: true });
    expect(store.findListings).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it.each([
    [{ restaurant: { name: "" } }, "Restaurant name is required."],
    [{ contact: { manager_email: "nope" } }, "A valid manager email is required."],
    [{ elapsedMs: 10 }, "Please take a moment to review your answers."],
    [{ answers: { note: "x".repeat(64_001) } }, "Submission is too large."],
  ])("still refuses invalid input %#", async (changes, error) => {
    const reply = await setup().submit(payload(changes));
    expect(reply).toMatchObject({ status: 400, body: { error } });
  });
  it("answers 500 rather than creating a duplicate when the lookup fails", async () => {
    const { store, submit } = setup();
    store.findListings.mockRejectedValueOnce(new Error("down"));
    expect((await submit()).status).toBe(500);
    expect(store.createListing).not.toHaveBeenCalled();
  });
});
