/** Longest accepted text, after trimming. */
export const MAX_LENGTH = { name: 120, city: 120, message: 2000 } as const;

const LABEL = { name: "Your name", city: "The city", message: "Your message" } as const;

/** What to tell someone whose text would not fit, or null when it all does. */
export function tooLongMessage(payload: Record<string, unknown>): string | null {
  for (const field of ["name", "city", "message"] as const) {
    const value = payload[field];
    if (typeof value === "string" && value.trim().length > MAX_LENGTH[field]) {
      return `${LABEL[field]} is too long. Please keep it to ${MAX_LENGTH[field]} characters.`;
    }
  }
  return null;
}
