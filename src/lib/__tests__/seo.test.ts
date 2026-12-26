import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalUrl, DEFAULT_SEO, pageTitle, ROUTE_SEO } from "@/config/seo";
import { renderHead } from "../../../scripts/generate-heads";

const index = readFileSync("index.html", "utf8");

describe("canonicalUrl", () => {
  it("drops www, query strings, hashes and trailing slashes", () => {
    expect(canonicalUrl("/")).toBe("https://allergyvoices.com/");
    expect(canonicalUrl("/recalls/?utm_source=x#top")).toBe("https://allergyvoices.com/recalls");
    expect(canonicalUrl("https://www.allergyvoices.com/about")).toBe("https://allergyvoices.com/about");
  });
});

describe("static page heads", () => {
  it("keeps index.html in step with the shared defaults", () => {
    expect(index).toContain(`<title>${DEFAULT_SEO.title}</title>`);
    expect(index).toContain(`<meta name="description" content="${DEFAULT_SEO.description}" />`);
    // index.html also answers for routes without a file of their own.
    expect(index).not.toContain('rel="canonical"');
  });

  it.each(Object.entries(ROUTE_SEO))("describes %s and nothing else", (path, seo) => {
    const html = renderHead(index, path, seo);
    const url = `https://allergyvoices.com${path}`;
    expect(html).toContain(`<title>${pageTitle(seo.title)}</title>`);
    expect(html).toContain(`<link rel="canonical" href="${url}" />`);
    expect(html).toContain(`<meta property="og:url" content="${url}" />`);
    expect(html.split(seo.description)).toHaveLength(4);
    expect(html).not.toContain(DEFAULT_SEO.title);
    expect(html).not.toContain(DEFAULT_SEO.description);
    expect(html).toContain('"@type": "Organization"');
  });

  it("escapes text and leaves dollar amounts alone", () => {
    const html = renderHead(index, "/x", { title: 'A "b" <c> & d', description: "Pay $19 or $& a month" });
    expect(html).toContain("<title>A &quot;b&quot; &lt;c&gt; &amp; d | AllergyVoices</title>");
    expect(html).toContain('content="Pay $19 or $&amp; a month"');
  });

  it("fails the build if index.html loses a tag it needs", () => {
    expect(() => renderHead(index.replace(/<title>.*<\/title>/, ""), "/x", DEFAULT_SEO)).toThrow();
  });
});
