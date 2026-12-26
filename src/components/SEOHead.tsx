import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { canonicalUrl, DEFAULT_SEO, OG_IMAGE, pageTitle } from "@/config/seo";

const DEFAULT_KEYWORDS =
  "food allergies, food allergy resources, allergen recalls, food allergy research, food allergy families, allergist, anaphylaxis";

interface SEOHeadProps {
  title?: string;
  description?: string;
  keywords?: string;
  /** A path or address. Defaults to the current page. */
  canonical?: string;
  ogImage?: string;
  ogType?: string;
  /** Page-specific JSON-LD, added beside the Organization data in index.html. */
  structuredData?: object;
  noindex?: boolean;
}

function setMeta(attribute: "name" | "property", key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = content;
}

interface HeadValues {
  title: string;
  description: string;
  keywords: string;
  url: string;
  image: string;
  type: string;
  robots: string;
  jsonLd?: string;
}

function applyHead(head: HeadValues) {
  document.title = head.title;
  setMeta("name", "description", head.description);
  setMeta("name", "keywords", head.keywords);
  setMeta("name", "robots", head.robots);

  setMeta("property", "og:type", head.type);
  setMeta("property", "og:title", head.title);
  setMeta("property", "og:description", head.description);
  setMeta("property", "og:image", head.image);
  setMeta("property", "og:url", head.url);
  setMeta("property", "og:site_name", "AllergyVoices");

  setMeta("name", "twitter:card", "summary_large_image");
  setMeta("name", "twitter:title", head.title);
  setMeta("name", "twitter:description", head.description);
  setMeta("name", "twitter:image", head.image);

  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.appendChild(link);
  }
  link.href = head.url;

  // Our own script element, so the Organization data in index.html stays.
  let script = document.head.querySelector<HTMLScriptElement>("script[data-page-jsonld]");
  if (!head.jsonLd) {
    script?.remove();
    return;
  }
  if (!script) {
    script = document.createElement("script");
    script.type = "application/ld+json";
    script.dataset.pageJsonld = "";
    document.head.appendChild(script);
  }
  script.textContent = head.jsonLd;
}

const SEOHead = ({
  title = DEFAULT_SEO.title,
  description = DEFAULT_SEO.description,
  keywords = DEFAULT_KEYWORDS,
  canonical,
  ogImage = OG_IMAGE,
  ogType = "website",
  structuredData,
  noindex = false,
}: SEOHeadProps) => {
  const { pathname } = useLocation();
  const url = canonicalUrl(canonical ?? pathname);
  const jsonLd = structuredData && JSON.stringify(structuredData);

  useEffect(() => {
    applyHead({
      title: pageTitle(title),
      description,
      keywords,
      url,
      image: ogImage,
      type: ogType,
      robots: noindex ? "noindex, follow" : "index, follow",
      jsonLd,
    });
  }, [title, description, keywords, url, ogImage, ogType, noindex, jsonLd]);

  // A page without its own SEOHead must not inherit the last one's.
  useEffect(
    () => () =>
      applyHead({
        title: DEFAULT_SEO.title,
        description: DEFAULT_SEO.description,
        keywords: DEFAULT_KEYWORDS,
        url: canonicalUrl(window.location.pathname),
        image: OG_IMAGE,
        type: "website",
        robots: "index, follow",
      }),
    [],
  );

  return null;
};

export default SEOHead;
