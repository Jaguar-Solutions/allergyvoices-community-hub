export interface SetupRequest { restaurant: string; contact: string; email: string; text: string }

export function formatRequest(value: unknown): SetupRequest | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (data.honeypot || typeof data.elapsedMs !== "number" || data.elapsedMs < 1000) return null;
  const lines = [];
  for (const key of ["restaurant", "city", "contact", "email", "phone", "menu"]) {
    const field = data[key] ?? "";
    if (typeof field !== "string" || /[\r\n]/.test(field)) return null;
    const text = field.trim();
    if (!text && (key === "phone" || key === "menu")) continue;
    if (!text || text.length > (key === "menu" ? 500 : key === "email" ? 254 : 120)) return null;
    if (key === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return null;
    lines.push(`${key}: ${text}`);
  }
  // Campaign attribution is a bonus: anything unusable is ignored, never refused.
  const source = typeof data.source === "string" ? data.source.trim() : "";
  if (source && source.length <= 200 && !/[\p{Cc}\u2028\u2029]/u.test(source)) {
    lines.push(`source: ${source}`);
  }
  return {
    restaurant: String(data.restaurant).trim(),
    contact: String(data.contact).trim(),
    email: String(data.email).trim(),
    text: lines.join("\n"),
  };
}

/**
 * Whether a name could put a link or a phone number in the confirmation. Anyone
 * can type someone else's address into the form, so the email must not carry
 * their links or numbers. It errs on the side of refusing: "St.John" only costs
 * a neutral greeting.
 */
function mayCarrySpam(name: string): boolean {
  // Control characters, line separators and text-direction overrides can disguise one.
  if (/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(name)) return true;
  // Read it as a mail app would: full-width forms as plain ones, invisible characters gone.
  const plain = name.normalize("NFKC").replace(/[\p{Cf}\p{Variation_Selector}]/gu, "").replace(/\u3002/g, ".");
  // Seven digits, however they are spaced, are enough for a phone number.
  if ((plain.match(/\p{Nd}/gu)?.length ?? 0) >= 7) return true;
  return /\/\/|www\.|\b(?:https?|ftp|mailto|tel|sms):|\S@\S|\.[\p{L}\p{M}]{2,}|\d+\.\d+\.\d+\.\d+/iu.test(plain);
}

/**
 * Whether the text is an address and nothing more. The form also accepts
 * `Visit-spam.com<someone@example.com>`, which is harmless as our reply address
 * but would show the sender's words as the recipient's name in a confirmation.
 */
export function isBareAddress(email: string): boolean {
  return /^[\w.!#$%&'*+/=?^`{|}~-]+@[\p{L}\p{M}\p{N}-]+(?:\.[\p{L}\p{M}\p{N}-]+)+$/u.test(email);
}

export const CONFIRMATION_SUBJECT = "We received your MenuBuilder request";

/** Plain text. The contact and restaurant names are the only form values in it. */
export function confirmationText({ contact, restaurant }: Pick<SetupRequest, "contact" | "restaurant">): string {
  return `${mayCarrySpam(contact) ? "Hi," : `Hi ${contact},`}

Thanks for your interest in MenuBuilder for ${mayCarrySpam(restaurant) ? "your restaurant" : restaurant}. A member of our team will reply by email.

To help us get started, reply with your menu as a PDF, photo or link.

Setup is free, and so are your first 60 days. No credit card needed.

If you didn't ask for this, you can ignore this email.

AllergyVoices
https://allergyvoices.com/menu-builder`;
}
