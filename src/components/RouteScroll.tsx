import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { routeMove } from "@/lib/route-scroll";

/** A lazy page can take this long to arrive before we stop waiting for it. */
const WAIT_MS = 10_000;
/** How long late content above a hash target may still push it around. */
const SETTLE_MS = 5_000;

/**
 * Calls `onFound` with the element as soon as it is showing. While a lazy page
 * loads, React keeps the old one in the document but hidden, so being present
 * is not enough.
 */
function whenShowing(selector: string, onFound: (el: HTMLElement) => void) {
  const find = () => {
    const el = document.querySelector<HTMLElement>(selector);
    return el && el.getClientRects().length > 0 ? el : null;
  };
  const now = find();
  if (now) {
    onFound(now);
    return () => {};
  }
  const observer = new MutationObserver(() => {
    const el = find();
    if (!el) return;
    stop();
    onFound(el);
  });
  const timer = window.setTimeout(() => stop(), WAIT_MS);
  const stop = () => {
    observer.disconnect();
    window.clearTimeout(timer);
  };
  observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ["style"] });
  return stop;
}

function focusWithoutScroll(el: HTMLElement) {
  if (el.tabIndex < 0 && !el.hasAttribute("tabindex")) {
    el.tabIndex = -1;
    el.dataset.routeFocus = "";
  }
  el.focus({ preventScroll: true });
}

/** Scrolls to a hash target and holds it there while content above it loads. */
function reveal(target: HTMLElement) {
  if (target instanceof HTMLDetailsElement) target.open = true;
  const align = () => target.scrollIntoView({ block: "start", behavior: "instant" });
  align();
  focusWithoutScroll(target.querySelector<HTMLElement>(":scope > summary") ?? target);

  const observer = new ResizeObserver(align);
  observer.observe(document.body);
  // The visitor's own scrolling, tapping or typing always wins.
  const inputs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const stop = () => {
    observer.disconnect();
    window.clearTimeout(timer);
    inputs.forEach((name) => window.removeEventListener(name, stop));
  };
  const timer = window.setTimeout(stop, SETTLE_MS);
  inputs.forEach((name) => window.addEventListener(name, stop, { passive: true }));
  return stop;
}

/**
 * The one place that decides where a page starts.
 *
 * Followed links start at the top with focus on the new page's heading, so a
 * screen reader announces it. Back and forward keep the browser's position.
 * A #hash scrolls to and focuses its target, including on a page that is
 * still loading and when the visitor is already on that page.
 */
export function RouteScroll() {
  const { key, pathname, search, hash } = useLocation();
  const action = useNavigationType();
  const previousPath = useRef<string | null>(null);
  const previousSearch = useRef(search);

  useLayoutEffect(() => {
    const first = previousPath.current === null;
    const samePage = previousPath.current === pathname;
    const filtersOnly = samePage && previousSearch.current !== search;
    previousPath.current = pathname;
    previousSearch.current = search;

    const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const move = routeMove({ first, action, hash, filtersOnly, restored: entry?.type === "back_forward" });
    if (move.kind === "none") return;

    if (move.kind === "top" || !samePage) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }

    if (move.kind === "top") {
      const origin = document.activeElement;
      return whenShowing(
        "main h1",
        (heading) => {
          // Not if the visitor has already moved on to something else.
          const active = document.activeElement;
          if (active === origin || active === document.body) focusWithoutScroll(heading);
        },
      );
    }

    let release = () => {};
    const stopWaiting = whenShowing(
      `#${CSS.escape(move.id)}`,
      (target) => {
        release = reveal(target);
      },
    );
    return () => {
      stopWaiting();
      release();
    };
    // `key` changes on every navigation, including to the current address.
  }, [key, pathname, search, hash, action]);

  return null;
}
