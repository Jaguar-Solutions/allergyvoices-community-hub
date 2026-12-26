import type { Contact, Listing, ListingDetails } from "./handler.ts";

export interface Email {
  subject: string;
  html: string;
}

/** Everything here was typed by a stranger, including the restaurant name. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A line break in a subject makes the email service refuse the message. */
const oneLine = (value: string) => value.replace(/\s+/g, " ");

/** Same words whether the listing is new or not, so it reveals nothing. */
export function thankYouEmail(name: string): Email {
  return {
    subject: "Thank you for participating — Allergy Voices",
    html: `<p>Thank you for sharing how ${escapeHtml(name)} handles food allergy requests.</p>
     <p>Your information will be reviewed before appearing in our public directory.
     Participation does not imply certification or endorsement.</p>
     <p>If anything needs correcting, just reply to this email.</p>
     <p>— Allergy Voices</p>`,
  };
}

export function appliedEmail(details: ListingDetails, isResubmission: boolean): Email {
  return {
    subject: `${isResubmission ? "Updated" : "New"} restaurant submission: ${oneLine(details.name)}`,
    html: `<p><strong>${escapeHtml(details.name)}</strong> — ${escapeHtml(details.city)}, ${escapeHtml(details.state)}</p>
       <p>Consent to publish: ${details.publish_consent}</p>
       <p>Review it in the admin dashboard.</p>`,
  };
}

const COMPARED: Array<[keyof ListingDetails & keyof Listing, string]> = [
  ["name", "Name"],
  ["address_line1", "Address"],
  ["address_line2", "Address line 2"],
  ["city", "City"],
  ["state", "State"],
  ["postal_code", "Postal code"],
  ["phone", "Phone"],
  ["website", "Website"],
  ["cuisine", "Cuisine"],
  ["publish_consent", "Consent to publish"],
];

export interface HeldProposal {
  listing: Listing;
  proposed: ListingDetails;
  contact: Contact;
  /** Whether the submitted email is the one on file. */
  contactMatches: boolean;
  /** They answered the consent question with "no". */
  withdrawsConsent: boolean;
  submissionId: string;
}

/** Tells the team what was asked for and that none of it has happened. */
export function heldEmail(held: HeldProposal): Email {
  const { listing, proposed, contact } = held;
  const show = (value: unknown) =>
    escapeHtml((Array.isArray(value) ? value.join(", ") : String(value ?? "")) || "(blank)");
  const rows = COMPARED.map(([key, label]) => {
    const now = show(listing[key]);
    const next = show(proposed[key]);
    return `<tr><td>${label}</td><td>${now}</td><td>${now === next ? next : `<strong>${next}</strong>`}</td></tr>`;
  }).join("");

  return {
    subject: held.withdrawsConsent
      ? `ACTION NEEDED: asks not to be published (NOT applied): ${oneLine(listing.name)}`
      : `Changes to review (NOT applied): ${oneLine(listing.name)}`,
    html: `${
      held.withdrawsConsent
        ? `<p><strong>This submission asks for the restaurant NOT to be published. The listing has not been
       changed. Please confirm with the restaurant promptly. If they agree, hide the listing if it is
       published, then set its consent to No.</strong></p>`
        : ""
    }
      <p><strong>Nothing below has been applied.</strong> Someone sent the public form again for
      <strong>${escapeHtml(listing.name)}</strong> (listing status: ${listing.status}). The listing,
      its consent and its contact are as they were.</p>
      <table border="1" cellpadding="6" style="border-collapse:collapse">
        <tr><th>Field</th><th>Now</th><th>Proposed, NOT applied</th></tr>${rows}
      </table>
      <p>Submitted by: ${show(contact.manager_name)}, ${show(contact.position)}, ${show(contact.manager_email)}<br />
      ${
        held.contactMatches
          ? "This email address matches the contact on file, but anyone can type it."
          : "<strong>This email address does NOT match the contact on file.</strong>"
      }</p>
      <p>Before applying anything, check with the contact already on file. If the change is
      not theirs, there is nothing to undo. If it is, see "Repeat submissions held for review" in
      docs/RESTAURANT_PROGRAM.md for how to apply the details and the survey answers.</p>
      <p>Listing id: ${listing.id}<br />Submission id: ${held.submissionId}</p>`,
  };
}
