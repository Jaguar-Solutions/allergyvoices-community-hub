/**
 * Rate limiting for the public form functions.
 *
 * Counting happens in the database (`check_form_rate_limit`), because edge
 * function instances share no memory. No imports, so `npm test` can load it.
 *
 * It fails open: if the migration is not applied yet or the database does not
 * answer, the request goes through and the problem is logged. A broken limiter
 * must not cost us a restaurant's survey.
 */

export const RATE_LIMITS = {
  "menu-builder-request": { windowSeconds: 600, perClient: 5, total: 30 },
  "city-request": { windowSeconds: 600, perClient: 5, total: 30 },
  // A surveyor's tablet may deliver a day's queue at once.
  "restaurant-submit": { windowSeconds: 3600, perClient: 40, total: 200 },
  // Follows a survey, so the same allowance.
  "restaurant-interests": { windowSeconds: 3600, perClient: 40, total: 200 },
} as const;

export type LimitedForm = keyof typeof RATE_LIMITS;

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the caller may try again. */
  retryAfter: number;
}

export interface RateLimitDeps {
  env: (key: string) => string | undefined;
  fetch: typeof fetch;
  now?: () => number;
}

/** Avoid "required", "valid" and "too large": src/program/sync.ts parks a
 *  queued survey at once when it reads those. With any other wording it
 *  retries on later flushes, and parks the survey after five failures until
 *  someone taps "Send all now". Parked surveys stay on the device. */
export const RATE_LIMIT_MESSAGE =
  "We've received several submissions from this connection in a short time. " +
  "Please wait a while and try again, or email info@allergyvoices.com.";

/** First four groups of an IPv6 address: one connection usually owns a whole /64. */
function ipv6Network(address: string): string {
  const [head, tail] = address.toLowerCase().split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(":") : [];
    while (groups.length + end.length < 8) groups.push("0");
    groups.push(...end);
  }
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

/**
 * The caller's address, or null when there is none we can believe.
 *
 * `cf-connecting-ip` is written by the Cloudflare edge in front of
 * *.supabase.co from the actual connection. `x-forwarded-for` is deliberately
 * ignored: Cloudflare appends to whatever the caller sent, so its first entry
 * can be forged.
 */
export function clientAddress(headers: Headers): string | null {
  const address = headers.get("cf-connecting-ip")?.trim();
  if (!address) return null;
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  return address.includes(":") ? ipv6Network(address) : address;
}

/** Keyed, and different in every period, so stored values cannot be reversed
 *  by hashing all addresses or linked from one window to the next. */
export async function hashClient(
  secret: string,
  form: string,
  period: number,
  address: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`form-rate-limit|${form}|${period}|${address}`),
  );
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function checkRateLimit(
  form: LimitedForm,
  req: Request,
  deps: RateLimitDeps,
): Promise<RateLimitResult> {
  const open = { allowed: true, retryAfter: 0 };
  try {
    const url = deps.env("SUPABASE_URL");
    const secret = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !secret) throw new Error("database settings are missing");

    const { windowSeconds, perClient, total } = RATE_LIMITS[form];
    const address = clientAddress(req.headers);
    if (!address) console.warn(`rate limit: no client address for ${form}, using the overall ceiling only`);
    const period = Math.floor((deps.now ?? Date.now)() / (windowSeconds * 1000));

    const response = await deps.fetch(`${url}/rest/v1/rpc/check_form_rate_limit`, {
      method: "POST",
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_form: form,
        p_client_hash: address ? await hashClient(secret, form, period, address) : null,
        p_window_seconds: windowSeconds,
        p_max_per_client: perClient,
        p_max_total: total,
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error(`${response.status} ${(await response.text()).slice(0, 200)}`);

    const row = (await response.json())?.[0];
    if (typeof row?.allowed !== "boolean") throw new Error("unexpected reply");
    if (row.total_reached) console.error(`rate limit: overall ceiling reached for ${form}`);
    return { allowed: row.allowed, retryAfter: Math.max(0, Number(row.retry_after) || 0) };
  } catch (error) {
    console.error(`rate limit unavailable for ${form}, letting the request through`, error);
    return open;
  }
}

export function tooManyRequests(retryAfter: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify({ ok: false, error: RATE_LIMIT_MESSAGE }), {
    status: 429,
    headers: {
      "Content-Type": "application/json",
      ...headers,
      "Retry-After": String(Math.max(1, Math.ceil(retryAfter))),
    },
  });
}
