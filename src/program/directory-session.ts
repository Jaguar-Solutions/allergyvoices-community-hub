/** Kept while the admin moves between the review pages. Cleared by a reload. */

/** The restaurant looked at last, so that the list can return to its row. */
export const lastViewed: { id: string | null } = { id: null };

/** Notes typed but not saved, by metro area and restaurant. */
export const drafts = new Map<string, string>();
