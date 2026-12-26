#!/usr/bin/env tsx
/**
 * Writes one HTML file per route in ROUTE_SEO after the Vite build:
 * dist/_pages/menu-builder/pricing.html is dist/index.html with that page's
 * title, description, canonical address and link-preview tags.
 *
 * They live under _pages/, not at dist/menu-builder/pricing.html, because a
 * real dist/menu-builder/ folder would make Apache redirect /menu-builder to
 * /menu-builder/. public/.htaccess maps the routes to these files.
 *
 * This runs after the service worker is generated, so nothing here is added
 * to what the installed app downloads.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalUrl, OG_IMAGE, pageTitle, ROUTE_SEO, type RouteSeo } from "../src/config/seo";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function renderHead(html: string, path: string, seo: RouteSeo): string {
  const title = escapeHtml(pageTitle(seo.title));
  const description = escapeHtml(seo.description);
  const url = canonicalUrl(path);

  // Replacements are functions so that "$19" is not read as a pattern.
  const replaceOnce = (source: string, pattern: RegExp, tag: string) => {
    if (source.match(new RegExp(pattern, "g"))?.length !== 1) {
      throw new Error(`index.html must contain ${pattern} exactly once`);
    }
    return source.replace(pattern, () => tag);
  };

  let out = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
  for (const [attribute, key, content] of [
    ["name", "description", description],
    ["property", "og:title", title],
    ["property", "og:description", description],
    ["property", "og:image", OG_IMAGE],
    ["name", "twitter:title", title],
    ["name", "twitter:description", description],
    ["name", "twitter:image", OG_IMAGE],
  ]) {
    out = replaceOnce(
      out,
      new RegExp(`<meta ${attribute}="${key}"[^>]*>`),
      `<meta ${attribute}="${key}" content="${content}" />`,
    );
  }
  return replaceOnce(
    out,
    /<\/head>/,
    `  <link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />\n  </head>`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist");
  const html = readFileSync(join(dist, "index.html"), "utf8");
  for (const [path, seo] of Object.entries(ROUTE_SEO)) {
    const file = join(dist, "_pages", `${path}.html`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, renderHead(html, path, seo), "utf8");
  }
  console.log(`✓ wrote ${Object.keys(ROUTE_SEO).length} static page heads to dist/_pages/`);
}
