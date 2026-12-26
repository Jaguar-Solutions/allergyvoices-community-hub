export interface SetupRequest { restaurant: string; email: string; text: string }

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
    email: String(data.email).trim(),
    text: lines.join("\n"),
  };
}
