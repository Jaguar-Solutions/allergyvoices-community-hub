import { Link } from "react-router-dom";
import { ArrowRight, Check, Plus } from "lucide-react";
import { Container, PageLayout } from "@/components/layout";
import SEOHead from "@/components/SEOHead";
import { ROUTE_SEO } from "@/config/seo";
import { MenuNav } from "./MenuNav";

const questions = [
  ["When do I pay?", "Setup and the first 60 days are free. We’ll ask if you want to continue before the trial ends. You’ll only pay if you opt in."],
  ["What happens after the first year?", "We’ll share the renewal price before the founding rate ends. You can decide whether to continue."],
  ["Can I use my existing PDF?", "Yes. Send us your PDF or a menu link. We’ll prepare a draft for your kitchen to review. Your team supplies the allergen details and confirms the menu before publishing."],
  ["Does a directory listing cost extra?", "The Allergy Voices restaurant directory is free and separate. You can participate without subscribing to MenuBuilder."],
];

// Built from the questions on the page, so the two cannot disagree.
const faq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: questions.map(([name, text]) => ({
    "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text },
  })),
};

export default function MenuPricing() {
  return <PageLayout header={<MenuNav />}>
    <SEOHead {...ROUTE_SEO["/menu-builder/pricing"]} structuredData={faq} />
    <section className="bg-[hsl(42_50%_97%)] py-12 text-teal-950 md:py-20">
      <Container>
        <p className="text-center text-xs font-bold uppercase tracking-[.18em] text-teal-800">Founding restaurant offer</p>
        <h1 className="mt-4 text-center font-serif text-4xl font-bold tracking-tight sm:text-6xl">Try MenuBuilder free for 60 days</h1>
        <div className="mt-10 grid overflow-hidden rounded-3xl border border-teal-900/15 bg-white shadow-lg shadow-teal-950/5 md:grid-cols-[2fr_3fr]">
          <div className="bg-[hsl(174_65%_19%)] p-8 text-white sm:p-10">
            <p className="font-medium text-teal-100">After your free trial</p>
            <p className="my-3 flex items-baseline gap-2"><span className="font-serif text-7xl font-bold">$19</span> / month</p>
            <p>For your first year, per location.</p>
            <Link to="/menu-builder/get-started" className="mt-7 flex items-center justify-center gap-2 rounded-full bg-white px-4 py-3 font-semibold text-teal-950 hover:bg-teal-50">Request free setup <ArrowRight aria-hidden size={18}/></Link>
            <p className="mt-3 text-center text-sm text-teal-50">No credit card required</p>
          </div>
          <div className="self-center p-8 sm:p-10">
            <h2 className="font-serif text-3xl font-bold">What’s included</h2>
            <ul className="mt-5 space-y-4">
              {["Personal setup from your PDF or menu link", "Interactive filters for multiple allergens", "Preparation changes and cross-contact notes", "A shareable menu link and QR code", "Team access, menu updates and publication history"].map(item =>
                <li key={item} className="flex items-start gap-3"><Check aria-hidden className="shrink-0 rounded-full bg-teal-50 p-1 text-teal-800" />{item}</li>)}
            </ul>
          </div>
        </div>
      </Container>
    </section>
    <Container width="narrow" className="py-14 text-teal-950">
      <h2 className="mb-5 font-serif text-3xl font-bold">Common questions</h2>
      {questions.map(([q,a]) => <details key={q} className="group border-b py-5">
        <summary className="flex cursor-pointer items-center justify-between gap-3 font-semibold">{q}<Plus aria-hidden size={20} className="shrink-0 group-open:rotate-45"/></summary>
        <p className="mt-3 leading-relaxed">{a}</p>
      </details>)}
    </Container>
  </PageLayout>;
}
