import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, Check, ExternalLink, Sprout,
} from "lucide-react";
import SEOHead from "@/components/SEOHead";
import { ROUTE_SEO } from "@/config/seo";
import { Container, PageLayout } from "@/components/layout";
import demoQr from "@/assets/menu-demo-qr.svg";
import { track } from "@/lib/analytics";
import { DemoLink, MenuNav } from "./MenuNav";

function Flatbread() {
  return (
    <g transform="rotate(-28 28 28)">
      <rect x="4" y="10" width="48" height="36" rx="15" fill="hsl(28 63% 48%)" />
      <rect x="7" y="13" width="42" height="30" rx="13" fill="hsl(42 93% 74%)" />
      <path d="M14 27q1-13 13-9t10 9q10 11-7 12t-16-12" fill="ivory" />
      <g fill="tomato" stroke="firebrick"><circle cx="18" cy="24" r="5" /><circle cx="37" cy="23" r="5" /><circle cx="27" cy="34" r="5" /></g>
      <path fill="seagreen" d="M23 25q-2-10 9-9-2 9-9 9m10 6q6-6 11 2-9 4-11-2m-18-3q10 0 6 9-7-3-6-9" />
    </g>
  );
}

function Tacos() {
  return (
    <g transform="rotate(-28 28 28)">
      {[0, 17].map((y) => (
        <g key={y} transform={`translate(0 ${y})`}>
          <path d="M5 24Q11 2 30 7T51 24Z" fill="seagreen" />
          <path d="M17 15q-6-7 0-7t5 6m11 1q-4-7 2-7t4 7" stroke="coral" strokeWidth="5" fill="none" />
          <path d="M5 24Q23 5 51 24Q50 33 28 32T5 24" fill="hsl(43 93% 68%)" stroke="peru" strokeWidth="1.5" />
          <path d="M14 24h4m9-4h5m1 7h3" stroke="peru" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
    </g>
  );
}

function StirFry() {
  return (
    <>
      <circle cx="28" cy="28" r="24" fill="ivory" stroke="teal" strokeWidth="2" />
      <circle cx="28" cy="28" r="20" fill="wheat" />
      <path d="M16 32q5-8 10 0t13-9M13 24q5-8 10 0t13-9M23 40q7-7 12 1" stroke="peru" strokeWidth="3" fill="none" />
      <g fill="seagreen"><circle cx="19" cy="17" r="6" /><circle cx="13" cy="22" r="4" /><circle cx="35" cy="34" r="6" /><circle cx="42" cy="32" r="4" /></g>
      <path d="M14 31l7 7m9-24 7 7m-11 5-6 3" stroke="tomato" strokeWidth="4" strokeLinecap="round" />
    </>
  );
}

// A small, illustrative subset of the Hearth & Table demonstration menu. The
// statuses must match the demo data in the menu app (apps/api/src/seed).
const dishes = [
  {
    name: "Margherita Flatbread", icon: Flatbread, tint: "bg-orange-100 text-orange-800",
    contains: ["Milk", "Wheat"], possible: "", modification: "",
  },
  {
    name: "Shrimp Street Tacos", icon: Tacos, tint: "bg-rose-100 text-rose-800",
    contains: [], possible: "Wheat", modification: "",
  },
  {
    name: "Veggie Stir-Fry", icon: StirFry, tint: "bg-lime-100 text-lime-900",
    contains: ["Wheat", "Sesame"], possible: "", modification: "Sesame",
  },
];

function MenuPreview() {
  const [selected, setSelected] = useState(["Wheat"]);
  const used = useRef(false);
  const toggle = (name: string) => {
    if (!used.current) track("mb_preview_used");
    used.current = true;
    setSelected((current) => current.includes(name)
      ? current.filter((item) => item !== name) : [...current, name]);
  };
  return (
    <section aria-label="Interactive sample menu" className="relative isolate flex justify-center py-3">
      <div aria-hidden="true" className="absolute inset-x-0 top-1/2 -z-10 mx-auto aspect-square w-full max-w-[460px] -translate-y-1/2 rounded-full bg-teal-100/70" />
      <div className="w-full max-w-[322px] rounded-[2.6rem] border-[7px] border-slate-900 bg-white px-4 pb-6 pt-2 shadow-2xl shadow-teal-950/25 ring-2 ring-slate-500">
        <div className="mx-auto mb-4 h-4 w-20 rounded-full bg-slate-900" />
        <div className="flex items-center justify-center gap-2 font-serif text-2xl font-bold">
          <Sprout aria-hidden="true" /> Hearth &amp; Table
        </div>
        <p className="mt-1 text-center text-xs font-medium uppercase tracking-widest text-teal-800">Sample menu</p>
        <fieldset className="my-5">
          <legend className="mb-2 text-sm font-semibold">Try one or more allergens</legend>
          <div className="flex flex-wrap gap-1.5">
            {["Milk", "Wheat", "Sesame"].map((name) => {
              const active = selected.includes(name);
              return (
                <button key={name} type="button" aria-pressed={active}
                  className="inline-flex min-h-10 items-center gap-1 rounded-full border border-teal-800 px-2 text-sm font-medium hover:bg-teal-50 aria-pressed:bg-teal-900 aria-pressed:text-white"
                  onClick={() => toggle(name)}>
                  {active && <Check size={14} aria-hidden="true" />}{name}
                </button>
              );
            })}
          </div>
        </fieldset>
        <ul aria-live="polite" aria-atomic="true" className="divide-y border-y">
          {dishes.map(({ name, icon: Icon, tint, contains, possible, modification }) => {
            const matches = selected.filter((item) => contains.includes(item));
            return (
              <li key={name} className="flex items-center gap-3 py-3">
                <span className={`shrink-0 rounded-xl p-0.5 ${tint}`}><svg width="48" height="48" viewBox="0 0 56 56" aria-hidden="true"><Icon /></svg></span>
                <div className="text-xs leading-5">
                  <p className="text-sm font-semibold">{name}</p>
                  {matches.length > 0 && <p className="text-rose-800">Contains {matches.join(", ").toLowerCase()}</p>}
                  {selected.includes(modification) && <p>Ask about omitting sesame. Wheat remains in the soy sauce. Shared wok.</p>}
                  {selected.includes(possible) && <p className="text-amber-900">May contain wheat</p>}
                  {selected.length > 0 && !matches.length && !selected.includes(possible) && <p>No selected allergens listed</p>}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-xs leading-relaxed text-slate-600">Cross-contact is possible. Tell staff about your allergies before ordering.</p>
      </div>
    </section>
  );
}

const comparison = [
  {
    topic: "Avoiding more than one allergen",
    pdf: "Guests read each dish and compare the notes or symbols themselves.",
    menu: "Guests pick all their allergens at once. Every dish stays on the page, sorted into groups.",
  },
  {
    topic: "What each dish says",
    pdf: "Whatever your layout has room for.",
    menu: "Contains, may contain, change available, or not confirmed yet.",
  },
  {
    topic: "How current it is",
    pdf: "Shows a date if you add one.",
    menu: "Shows when your restaurant last confirmed it.",
  },
  {
    topic: "When a recipe changes",
    pdf: "Edit the file, then replace it online and reprint any copies.",
    menu: "The menu is updated online. The link and QR code stay the same.",
  },
  {
    topic: "Printing and reading in full",
    pdf: "Works well. It’s one file to print, hand over or read from start to finish.",
    menu: "Made for phones. You can keep offering your PDF beside it.",
  },
];

const jobs = [
  {
    who: "What we do",
    items: [
      "Set up your dishes, descriptions and prices from your PDF or link",
      "Ask you about anything the menu leaves unclear",
      "Publish it once you approve, and give you a menu link and QR code",
    ],
  },
  {
    who: "What you do",
    items: [
      "Send your menu",
      "Answer our questions about ingredients and preparation",
      "Confirm the allergen information, which always comes from your kitchen",
      "Tell us when a recipe changes, and confirm the update",
    ],
  },
];

const heading = "font-serif text-3xl font-bold tracking-tight sm:text-4xl";
const primaryButton = "inline-flex items-center gap-3 rounded-full bg-teal-800 px-6 py-3 font-semibold text-white hover:bg-teal-950";

export default function MenuBuilder() {
  return (
    <PageLayout header={<MenuNav />}>
      <SEOHead {...ROUTE_SEO["/menu-builder"]} />
      <div className="text-[hsl(174_65%_19%)]">
        <section className="bg-[hsl(42_50%_97%)]">
          <Container width="wide" className="grid items-center gap-10 py-12 md:grid-cols-[1.15fr_1fr] lg:gap-16 lg:py-16">
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.16em] text-teal-800">MenuBuilder for restaurants</p>
              <h1 className="mt-5 font-serif text-5xl font-bold leading-[1.04] tracking-tight lg:text-6xl xl:text-7xl">
                Help families choose <em className="text-teal-700">where to eat.</em>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-700">
                Guests can check each dish for multiple allergens before they visit. We build your interactive menu from your PDF or link. Your kitchen supplies and confirms the allergen details.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/menu-builder/get-started" className={primaryButton}>
                  Get started free <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <DemoLink placement="hero" className="inline-flex items-center gap-2 rounded-full border border-teal-800 px-6 py-3 font-semibold hover:bg-teal-50">
                  Try the full demo <ExternalLink size={16} aria-hidden="true" />
                </DemoLink>
              </div>
              <p className="mt-5 text-sm leading-relaxed">
                Free setup and 60 days free. No credit card needed.<br />
                After the trial, you pay only if you opt in. It’s $19/month per location for the first year. <Link className="font-semibold underline underline-offset-4" to="/menu-builder/pricing">See pricing</Link>
              </p>
            </div>
            <MenuPreview />
          </Container>
        </section>

        <section aria-labelledby="try-demo" className="bg-teal-900 text-white">
          <Container width="wide" className="flex items-center justify-between gap-12 py-12">
            <div className="max-w-2xl">
              <h2 id="try-demo" className={heading}>Try it as a guest</h2>
              <p className="mt-4 text-lg leading-relaxed">
                Open the demo and choose <strong>fish</strong> and <strong>wheat</strong>. You’ll see dishes in every group, including one the kitchen can change and one it hasn’t confirmed yet.
              </p>
              <p className="mt-3 text-teal-50">Hearth &amp; Table is a fictional restaurant.</p>
              <DemoLink placement="demo" className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-teal-950 hover:bg-teal-50">
                Open the live demo <ExternalLink size={18} aria-hidden="true" />
              </DemoLink>
            </div>
            {/* Desktop only: on a phone the button above does the same job. */}
            <figure className="hidden w-56 shrink-0 text-center lg:block">
              <img src={demoQr} width="176" height="176" alt="QR code that opens the Hearth &amp; Table demo menu" className="mx-auto rounded-xl" />
              <figcaption className="mt-3 text-sm">
                Scan to open it on your phone, or go to{" "}
                <DemoLink placement="demo" className="break-words underline underline-offset-4">allergyvoices.com/<wbr />menus/r/<wbr />hearth-and-table</DemoLink>
              </figcaption>
            </figure>
          </Container>
        </section>

        <Container width="wide" className="py-14">
          <section aria-labelledby="compare">
            <h2 id="compare" className={heading}>PDF or interactive menu?</h2>
            <p className="mt-3 text-slate-700">You can offer both. Here is how they differ.</p>
            <div aria-hidden="true" className="mt-8 hidden grid-cols-[2fr_3fr_3fr] gap-6 pb-3 text-sm font-bold uppercase tracking-wider text-teal-800 md:grid">
              <span /><span>PDF</span><span>Interactive menu</span>
            </div>
            <ul className="mt-6 border-b border-teal-800/25 md:mt-0">
              {comparison.map(({ topic, pdf, menu }) => (
                <li key={topic} className="grid gap-2 border-t border-teal-800/25 py-4 leading-relaxed md:grid-cols-[2fr_3fr_3fr] md:gap-6">
                  <h3 className="font-semibold">{topic}</h3>
                  <p className="text-slate-700"><span className="font-semibold text-teal-800 md:sr-only">PDF: </span>{pdf}</p>
                  <p><span className="font-semibold text-teal-800 md:sr-only">Interactive menu: </span>{menu}</p>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="setup" className="mt-14">
            <h2 id="setup" className={heading}>How setup works</h2>
            <p className="mt-3 max-w-2xl text-slate-700">We do the typing. The ingredient questions take some of your kitchen’s time, because only your team knows the answers.</p>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {jobs.map(({ who, items }) => (
                <div key={who} className="rounded-2xl border border-teal-900/15 p-6">
                  <h3 className="text-lg font-semibold">{who}</h3>
                  <ul className="mt-4 space-y-3">
                    {items.map((item) => (
                      <li key={item} className="flex gap-3 leading-relaxed">
                        <Check size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-teal-700" />{item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="who" className="mt-14 max-w-3xl">
            <h2 id="who" className={heading}>Who is behind this</h2>
            <p className="mt-4 text-lg leading-relaxed">
              AllergyVoices is a family-led food allergy initiative. It began with one family’s struggle to find places to eat with their child, who has food allergies. We don’t inspect, certify or rate restaurants.{" "}
              <Link to="/about" className="font-semibold text-teal-800 underline underline-offset-4">About AllergyVoices</Link>
            </p>
          </section>
        </Container>

        <section aria-labelledby="start" className="bg-[hsl(42_50%_97%)]">
          <Container width="wide" className="py-14 text-center">
            <h2 id="start" className={heading}>Send us your menu</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed">Setup and the first 60 days are free, with no credit card. After that it’s $19/month per location for the first year, only if you opt in.</p>
            <Link to="/menu-builder/get-started" className={`mt-6 ${primaryButton}`}>
              Get started free <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </Container>
        </section>
      </div>
    </PageLayout>
  );
}
