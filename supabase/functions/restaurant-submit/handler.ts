/**
 * What happens to a submitted survey. No Deno or network imports, so
 * `npm test` covers it; index.ts supplies the database and email.
 *
 * Name, city and state are public, so they prove nothing about who is
 * writing. A repeat submission may only change a listing that has never been
 * published, and only when it carries the contact email already on file.
 * Anything else is kept as a proposal for an admin, in an event. It must not
 * become a row in restaurant_submissions: publishing, editing, the CSV export
 * and the improvement report all use the newest row there.
 */

import { type RateLimitResult, tooManyRequests } from "../_shared/rate-limit.ts";
import { appliedEmail, heldEmail, thankYouEmail } from "./emails.ts";
import { sameText } from "./match.ts";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });

/** Keep in step with SURVEY_SCHEMA_VERSION in src/program/survey.ts. Edge
 *  functions can't import from src/; a test asserts the two stay equal. */
export const SCHEMA_VERSION = 2;

const PUBLISH_CONSENT = ["yes", "yes_contact_first", "no"] as const;
export type PublishConsent = (typeof PUBLISH_CONSENT)[number];

export interface ListingDetails {
  name: string;
  address_line1: string | null;
  address_line2: string | null;
  city: string;
  state: string;
  postal_code: string | null;
  website: string | null;
  phone: string | null;
  cuisine: string[];
  publish_consent: PublishConsent;
  wants_website_badge: boolean;
}

export interface Listing extends Omit<ListingDetails, "wants_website_badge"> {
  id: string;
  status: string;
  listing_source: string;
  published_at: string | null;
  published_submission_id: string | null;
  created_at: string;
}

export interface Contact {
  manager_name: string | null;
  manager_email: string;
  position: string | null;
}

export interface NewSubmission {
  id: string;
  restaurant_id: string;
  version: number;
  answers: Record<string, unknown>;
  schema_version: number;
  client_submission_id: string | null;
}

export interface NewEvent {
  event_type: string;
  note?: string;
  payload: Record<string, unknown>;
}

/** Every method throws when the database refuses. */
export interface Store {
  /** Submission id already stored or held under this client id. */
  findReplay(clientSubmissionId: string): Promise<string | null>;
  /** Listings that may match; the caller compares exactly. */
  findListings(name: string, city: string, state: string): Promise<Listing[]>;
  primaryEmail(restaurantId: string): Promise<string | null>;
  /** False, changing nothing, if the listing has ever been published. */
  updateUnpublished(restaurantId: string, changes: Record<string, unknown>): Promise<boolean>;
  createListing(row: Record<string, unknown>): Promise<string>;
  saveContact(restaurantId: string, contact: Contact): Promise<void>;
  nextVersion(restaurantId: string): Promise<number>;
  addSubmission(submission: NewSubmission): Promise<void>;
  addEvent(restaurantId: string, event: NewEvent): Promise<void>;
}

export interface HandlerDeps {
  store: () => Store;
  sendEmail: (to: string, subject: string, html: string) => Promise<void>;
  limit: (req: Request) => Promise<RateLimitResult>;
  adminEmail: string | undefined;
  newId: () => string;
}

/** Answers are stored as opaque JSON: rendering is driven by the question
 *  registry in src/program/survey.ts, so unknown keys are simply ignored
 *  everywhere. We bound the size and validate only the fields that have a
 *  database-level effect. */
const MAX_ANSWERS_BYTES = 64_000;

interface Payload {
  restaurant?: Record<string, unknown>;
  contact?: Record<string, unknown>;
  answers?: Record<string, unknown>;
  honeypot?: string;
  elapsedMs?: number;
  clientSubmissionId?: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function str(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function optionalStr(value: unknown, max: number): string | null {
  if (value == null || value === "") return null;
  return str(value, max);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Restaurants type "example.com" more often than "https://example.com".
 * Stored bare, it renders as a relative link on the profile page and sends
 * visitors to a 404 on our own domain.
 */
function normalizeWebsite(value: unknown): string | null {
  const raw = optionalStr(value, 500);
  if (!raw) return null;
  if (/^(javascript|data|vbscript):/i.test(raw)) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("//")) return `https:${raw}`;
  return `https://${raw}`;
}

const everPublished = (listing: Listing) =>
  listing.status === "published" ||
  listing.published_at !== null ||
  listing.published_submission_id !== null;

/** The live listing if there is one, otherwise the oldest. */
function pickListing(listings: Listing[], name: string, city: string): Listing | undefined {
  return listings
    .filter((l) => sameText(l.name, name) && sameText(l.city, city))
    .sort(
      (a, b) =>
        Number(everPublished(b)) - Number(everPublished(a)) ||
        a.created_at.localeCompare(b.created_at),
    )[0];
}

export const createHandler = (deps: HandlerDeps) => async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  let payload: Payload;
  try {
    payload = (await req.json()) ?? {};
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  // --- spam checks --------------------------------------------------------
  // A hidden field no human ever sees, plus a floor on how fast the form
  // could plausibly be completed.
  if (payload.honeypot) {
    return json({ ok: true }); // Look successful; write nothing.
  }
  if (typeof payload.elapsedMs === "number" && payload.elapsedMs < 3000) {
    return json({ error: "Please take a moment to review your answers." }, 400);
  }

  // --- validation ---------------------------------------------------------
  const r = payload.restaurant ?? {};
  const c = payload.contact ?? {};

  const name = str(r.name, 200);
  const city = str(r.city, 100);
  const stateRaw = str(r.state, 2);
  const managerEmail = str(c.manager_email, 255);

  if (!name) return json({ error: "Restaurant name is required." }, 400);
  if (!city) return json({ error: "City is required." }, 400);
  if (!stateRaw) return json({ error: "State is required." }, 400);
  if (!managerEmail || !EMAIL_RE.test(managerEmail)) {
    return json({ error: "A valid manager email is required." }, 400);
  }

  const answers = (payload.answers ?? {}) as Record<string, unknown>;
  if (JSON.stringify(answers).length > MAX_ANSWERS_BYTES) {
    return json({ error: "Submission is too large." }, 400);
  }

  const consentValue = answers.publish_consent;
  const publishConsent: PublishConsent =
    typeof consentValue === "string" &&
    (PUBLISH_CONSENT as readonly string[]).includes(consentValue)
      ? (consentValue as PublishConsent)
      : "no"; // Absent or unrecognized consent must never mean "publish".

  const details: ListingDetails = {
    name,
    address_line1: optionalStr(r.address_line1, 300),
    address_line2: optionalStr(r.address_line2, 300),
    city,
    state: stateRaw.toUpperCase(),
    postal_code: optionalStr(r.postal_code, 20),
    website: normalizeWebsite(r.website),
    phone: optionalStr(r.phone, 32),
    cuisine: Array.isArray(r.cuisine)
      ? r.cuisine.map((x) => str(x, 60)).filter((x): x is string => x !== null).slice(0, 10)
      : [],
    publish_consent: publishConsent,
    wants_website_badge: answers.wants_website_badge === "yes",
  };
  const contact: Contact = {
    manager_name: optionalStr(c.manager_name, 200),
    manager_email: managerEmail,
    position: optionalStr(c.position, 120),
  };
  const clientSubmissionId =
    typeof payload.clientSubmissionId === "string" &&
    UUID_RE.test(payload.clientSubmissionId)
      ? payload.clientSubmissionId.toLowerCase()
      : null;

  try {
    const store = deps.store();

    // --- idempotency ------------------------------------------------------
    // Offline submissions carry a client-generated id. If we've already
    // stored this one, the surveyor's device just didn't hear us say so the
    // first time. Checked before the limit so a replay costs no attempts.
    if (clientSubmissionId) {
      const storedId = await store.findReplay(clientSubmissionId);
      if (storedId) return json({ ok: true, id: storedId });
    }

    const limit = await deps.limit(req);
    if (!limit.allowed) return tooManyRequests(limit.retryAfter, corsHeaders);

    // The reply carries this id and never the listing's own, which would tell
    // the caller whether the listing was already there.
    const submissionId = deps.newId();

    // --- dedupe -----------------------------------------------------------
    // A restaurant filling the form in twice should not create a second
    // listing competing with itself in the directory.
    const existing = pickListing(await store.findListings(name, city, details.state), name, city);

    let restaurantId: string;
    let version = 1;
    let held = false;
    let contactMatches = false;
    let unfinished = false;

    if (existing) {
      restaurantId = existing.id;
      const storedEmail = await store.primaryEmail(restaurantId);
      contactMatches = sameText(storedEmail, managerEmail);
      version = await store.nextVersion(restaurantId);
      // Left behind when a first attempt failed before its contact was saved.
      // It has no answers, no contact and no admin work, so completing it
      // gives a stranger nothing that submitting first would not have.
      unfinished =
        storedEmail === null &&
        version === 1 &&
        existing.status === "submitted" &&
        existing.listing_source === "self_submitted";
      const { name: _name, city: _city, state: _state, ...changes } = details;
      held =
        everPublished(existing) ||
        !(contactMatches || unfinished) ||
        !(await store.updateUnpublished(restaurantId, { ...changes, status: "submitted" }));
    } else {
      restaurantId = await store.createListing({
        ...details,
        status: "submitted",
        listing_source: "self_submitted",
      });
    }

    let adminEmail;
    if (held) {
      const withdrawsConsent = consentValue === "no";
      // Contact details are fine here: only admins can read this table, which
      // is stricter than restaurant_contacts.
      await store.addEvent(restaurantId, {
        event_type: "resubmission_held",
        note:
          (withdrawsConsent ? "ACTION NEEDED: this asks for the restaurant NOT to be published. " : "") +
          "Changes and answers NOT applied, pending review. " +
          `Sent by ${managerEmail} (${contactMatches ? "matches" : "does not match"} the contact on file). ` +
          `Submission id ${submissionId}.`,
        payload: {
          submission_id: submissionId,
          client_submission_id: clientSubmissionId,
          proposed: details,
          contact,
          answers,
          schema_version: SCHEMA_VERSION,
        },
      });
      adminEmail = heldEmail({
        listing: existing!, proposed: details, contact, contactMatches, withdrawsConsent, submissionId,
      });
    } else {
      await store.saveContact(restaurantId, contact);
      await store.addSubmission({
        id: submissionId,
        restaurant_id: restaurantId,
        version,
        answers,
        schema_version: SCHEMA_VERSION,
        client_submission_id: clientSubmissionId,
      });
      const isResubmission = Boolean(existing) && !unfinished;
      try {
        await store.addEvent(restaurantId, {
          event_type: isResubmission ? "resubmitted" : "submitted",
          payload: { version, publish_consent: publishConsent },
        });
      } catch (error) {
        console.error("event insert failed", error); // The survey itself is safe.
      }
      adminEmail = appliedEmail(details, isResubmission);
    }

    // --- notifications ----------------------------------------------------
    const thanks = thankYouEmail(name);
    await deps.sendEmail(managerEmail, thanks.subject, thanks.html);
    if (deps.adminEmail) {
      await deps.sendEmail(deps.adminEmail, adminEmail.subject, adminEmail.html);
    } else if (held) {
      console.error(`resubmission held for listing ${restaurantId}, but PROGRAM_ADMIN_EMAIL is not set`);
    }

    return json({ ok: true, id: submissionId });
  } catch (error) {
    console.error("restaurant submission failed", error);
    return json({ error: "Could not save your submission. Please try again." }, 500);
  }
};
