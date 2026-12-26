/**
 * The only events this site sends to Google Analytics, for the MenuBuilder
 * pages. Each parameter has a fixed list of values, checked here as well as by
 * the types, so nothing a visitor types or picks can be passed along.
 *
 * Page views are not sent from here. The gtag config call in index.html
 * reports the first one; later ones depend on the GA4 setting "Page changes
 * based on browser history events", and sending our own could count twice.
 */
const EVENTS = {
  mb_preview_used: {},
  mb_demo_open: { placement: ["header", "hero", "demo"] },
  mb_form_start: {},
  mb_form_error: { kind: ["limited", "rejected", "server", "network"] },
  mb_form_sent: {},
} as const;

type Events = typeof EVENTS;
type Params<E extends keyof Events> = {
  [K in keyof Events[E]]: Events[E][K] extends readonly (infer V)[] ? V : never;
};
export type DemoPlacement = Params<"mb_demo_open">["placement"];
export type FormErrorKind = Params<"mb_form_error">["kind"];

export function track<E extends keyof Events>(
  event: E,
  ...[params]: keyof Events[E] extends never ? [] : [Params<E>]
): void {
  const gtag = (globalThis as { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag !== "function" || !Object.keys(EVENTS).includes(event)) return;

  const sent: Record<string, string> = {};
  for (const [key, allowed] of Object.entries(EVENTS[event]) as [string, readonly string[]][]) {
    const value = (params as Record<string, string> | undefined)?.[key];
    if (value && allowed.includes(value)) sent[key] = value;
  }
  try {
    gtag("event", event, sent);
  } catch {
    // Measurement must never get in the way of the page.
  }
}
