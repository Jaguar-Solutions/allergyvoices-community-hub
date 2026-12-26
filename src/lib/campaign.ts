/**
 * Which of our own links or adverts brought someone here.
 *
 * Reads four utm_ labels from the address the visitor landed on and keeps
 * them for this browser tab only. They are sent with a MenuBuilder setup
 * request, as one line of text.
 */
const LABELS = ["utm_source", "utm_medium", "utm_campaign", "utm_content"] as const;
/** Four labels at this length fit the 200 characters the function accepts. */
const MAX_VALUE = 36;
const STORAGE_KEY = "av-campaign";

let current = "";

export function readCampaign(search: string): string {
  const params = new URLSearchParams(search);
  return LABELS.flatMap((label) => {
    // Campaign names only need these characters. Leaving out the rest keeps
    // it to one line and keeps email addresses from surviving intact.
    const value = (params.get(label) ?? "").replace(/[^\w.\- ]/g, "").trim().slice(0, MAX_VALUE);
    return value ? [`${label}=${value}`] : [];
  }).join("; ");
}

/** Call once, when the site is opened. */
export function captureCampaign(): void {
  const landed = readCampaign(window.location.search);
  try {
    if (landed) sessionStorage.setItem(STORAGE_KEY, landed);
    current = landed || sessionStorage.getItem(STORAGE_KEY) || "";
  } catch {
    current = landed; // Storage is blocked: remember it until the tab reloads.
  }
}

export function campaignSource(): string | undefined {
  return current || undefined;
}
