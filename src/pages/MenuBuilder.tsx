import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, Check, ClipboardCheck, ExternalLink, FileText, QrCode,
  Sprout,
} from "lucide-react";
import SEOHead from "@/components/SEOHead";
import { Container, PageLayout } from "@/components/layout";
import { MenuNav } from "./MenuNav";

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

// A small, illustrative subset of the Hearth & Table demonstration menu.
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
                  onClick={() => setSelected((current) => current.includes(name)
                    ? current.filter((item) => item !== name) : [...current, name])}>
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

const steps = [
  { icon: FileText, title: "Send your menu", body: "Share your PDF or website link. We’ll set up your dishes and prices so you can start with a draft." },
  { icon: ClipboardCheck, title: "Review with your kitchen", body: "Check ingredients, flag possible cross-contact and describe changes your kitchen can make. You confirm the details before publishing." },
  { icon: QrCode, title: "Share one QR code", body: "Put it on tables or link to the menu from your website. When a recipe changes, publish the update without reprinting the code." },
];

export default function MenuBuilder() {
  return (
    <PageLayout header={<MenuNav />}>
      <SEOHead
        title="MenuBuilder | Interactive Allergen Menus for Restaurants"
        description="Turn your restaurant’s PDF into an interactive QR menu. Your team confirms ingredients and preparation details. Guests explore allergens on their phones."
        canonical="https://allergyvoices.com/menu-builder"
      />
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
                <Link to="/menu-builder/get-started" className="inline-flex items-center gap-3 rounded-full bg-teal-800 px-6 py-3 font-semibold text-white hover:bg-teal-950">
                  Get started free <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <a href="https://allergyvoices.com/menus/r/hearth-and-table" className="inline-flex items-center gap-2 rounded-full border border-teal-800 px-6 py-3 font-semibold hover:bg-teal-50">
                  Try the full demo <ExternalLink size={16} aria-hidden="true" />
                </a>
              </div>
              <p className="mt-5 text-sm leading-relaxed">
                Free setup and 60 days free. No credit card needed.<br />
                After the trial, you pay only if you opt in. It’s $19/month per location for the first year. <Link className="font-semibold underline underline-offset-4" to="/menu-builder/pricing">See pricing</Link>
              </p>
            </div>
            <MenuPreview />
          </Container>
        </section>
        <Container width="wide" className="py-16">
          <h2 className="font-serif text-4xl font-bold tracking-tight">From PDF to table</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {steps.map(({ icon: Icon, title, body }, index) => (
              <li key={title} className="border-t border-teal-800/25 pt-6">
                <Icon size={30} className="text-teal-700" aria-hidden="true" />
                <h3 className="mt-4 text-lg font-semibold">{index + 1}. {title}</h3>
                <p className="mt-2 leading-relaxed text-slate-700">{body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-12 text-lg">
            Guests can open the link at home or scan the QR code at the table. No app needed.{" "}
            <Link to="/menu-builder/get-started" className="font-semibold text-teal-800 underline underline-offset-4">Request free setup</Link>
          </p>
        </Container>
      </div>
    </PageLayout>
  );
}
