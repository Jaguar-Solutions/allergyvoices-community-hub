/**
 * Titles, descriptions and addresses for search results and link previews.
 *
 * SEOHead uses this in the browser and scripts/generate-heads.ts writes the
 * same values into static HTML after the build, for link previews and
 * crawlers that do not run JavaScript.
 */
import { LAUNCH_CITIES_PHRASE } from "./launch";

export const SITE_URL = "https://allergyvoices.com";

/** Absolute: Facebook, LinkedIn and iMessage do not resolve a relative one. */
export const OG_IMAGE = `${SITE_URL}/og-image.png`;

export interface RouteSeo {
  title: string;
  description: string;
}

/** The homepage, and what index.html says for any route without its own file. */
export const DEFAULT_SEO: RouteSeo = {
  title: "AllergyVoices — Every ingredient matters. Every voice counts.",
  description:
    "A calm, practical hub for food allergy families. Plain-language medical findings, recalls from official sources, and real-world resources for home, school, dining, and travel.",
};

/** Routes that get a static HTML head of their own. */
export const ROUTE_SEO = {
  "/menu-builder": {
    title: "MenuBuilder | Interactive Allergen Menus for Restaurants",
    description:
      "Turn your restaurant’s PDF into an interactive QR menu. Your team confirms ingredients and preparation details. Guests explore allergens on their phones.",
  },
  "/menu-builder/pricing": {
    title: "MenuBuilder pricing for restaurants",
    description:
      "Try MenuBuilder with free setup and 60 days free. Founding restaurants pay $19 a month per location for their first year if they continue.",
  },
  "/menu-builder/get-started": {
    title: "Request free MenuBuilder setup",
    description:
      "Share your restaurant’s menu and get personal help creating your interactive allergen menu.",
  },
  "/restaurants": {
    title: "Options for restaurants",
    description:
      "List how your restaurant handles food allergies in a free public directory, or have us build an interactive allergen menu. The two are separate.",
  },
  // Worded to stay true before and after the first listing is published.
  "/restaurants/directory": {
    title: "Restaurant Directory",
    description: `A free directory where restaurants describe how they handle food-allergy requests, starting in ${LAUNCH_CITIES_PHRASE}.`,
  },
  "/recalls": {
    title: "Recalls and Alerts",
    description:
      "Food allergen recalls and alerts pulled from FDA, USDA FSIS, Canada, and UK FSA, with structured details and links to the official source.",
  },
  "/findings": {
    title: "Latest Medical Findings",
    description:
      "Plain-language summaries of food allergy research, FDA updates, treatment news, and clinical trials. Reviewed before publishing; sources always linked.",
  },
  "/about": {
    title: "About AllergyVoices",
    description:
      "AllergyVoices began with one family's search for safe places to eat. It is now a community effort to make dining, shopping, and living with food allergies safer and more inclusive.",
  },
} satisfies Record<string, RouteSeo>;

export function pageTitle(title: string): string {
  return title.includes("AllergyVoices") ? title : `${title} | AllergyVoices`;
}

/** One address per page: no www, query string, hash or trailing slash. */
export function canonicalUrl(path: string): string {
  const { pathname } = new URL(path, SITE_URL);
  return SITE_URL + (pathname.replace(/\/+$/, "") || "/");
}
