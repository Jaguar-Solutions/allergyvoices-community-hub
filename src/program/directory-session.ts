/** Kept while moving between pages. Cleared by a reload. */

/** The restaurant looked at last, so that the list can return to its row. */
export const lastViewed: { id: string | null } = { id: null };

/** The last search on a public area page. Allergens are health details, so they never go in the address or on disk. */
export const areaSearches = new Map<string, { place: string; name: string; allergens: string[]; shown: number }>();

/** Notes typed but not saved, by metro area and restaurant. */
export const drafts = new Map<string, string>();
