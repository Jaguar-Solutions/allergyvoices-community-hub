import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, FileText, ClipboardCheck, QrCode } from "lucide-react";
import { Container, PageLayout } from "@/components/layout";
import SEOHead from "@/components/SEOHead";
import { ROUTE_SEO } from "@/config/seo";
import { track, type FormErrorKind } from "@/lib/analytics";
import { campaignSource } from "@/lib/campaign";
import { supabase } from "@/integrations/supabase/client";
import { MenuNav } from "./MenuNav";

const fields = [
  ["restaurant", "Restaurant name", "organization", "text", true],
  ["city", "City and state", "off", "text", true],
  ["contact", "Your name", "name", "text", true],
  ["email", "Email", "email", "email", true],
  ["phone", "Phone", "tel", "tel", false],
  ["menu", "Website or menu link", "url", "text", false],
] as const;
const steps = [
  [FileText, "We build your draft", "Share a link now or email us a PDF later."],
  [ClipboardCheck, "Your kitchen reviews it", "Add ingredient and preparation details, then confirm what guests will see."],
  [QrCode, "Share your menu", "We publish it when you approve. Then share the link or QR code with guests."],
] as const;

/** Which kind of failure it was, from what supabase-js throws. */
function errorKind(error: unknown): FormErrorKind {
  const status = (error as { context?: { status?: number } } | null)?.context?.status;
  if (status === 429) return "limited";
  if (status && status < 500) return "rejected";
  return status ? "server" : "network";
}

export default function MenuGetStarted() {
  const [status, setStatus] = useState<"ready" | "sending" | "sent" | FormErrorKind>("ready");
  const [confirmationSent, setConfirmationSent] = useState(false);
  const started = useRef(Date.now());
  const typing = useRef(false);
  const failure = useRef<HTMLParagraphElement>(null);
  const confirmation = useRef<HTMLHeadingElement>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setStatus("sending");
    try {
      const { data, error } = await supabase.functions.invoke("menu-builder-request", {
        body: { ...values, elapsedMs: Date.now() - started.current, source: campaignSource() },
      });
      if (error) throw error;
      // A reply without "ok" is not a confirmation.
      if (!data?.ok) throw { context: { status: 502 } };
      setConfirmationSent(data.confirmationSent === true);
      setStatus("sent");
      track("mb_form_sent");
      requestAnimationFrame(() => confirmation.current?.focus());
    } catch (error) {
      const kind = errorKind(error);
      setStatus(kind);
      track("mb_form_error", { kind });
      // The button was disabled while sending, which dropped keyboard focus.
      requestAnimationFrame(() => failure.current?.focus());
    }
  }

  return <PageLayout header={<MenuNav />}>
    <SEOHead {...ROUTE_SEO["/menu-builder/get-started"]} />
    <section className="bg-[hsl(42_50%_97%)] py-10 text-teal-950 md:py-20">
      <Container className="grid gap-8 md:grid-cols-[4fr_5fr] md:gap-12">
        <div className="md:pt-6">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-teal-800">Free setup · 60 days free</p>
          <h1 className="mt-4 font-serif text-4xl font-bold tracking-tight sm:text-5xl">Let’s build your allergen menu.</h1>
          <p className="mt-5 leading-relaxed">Tell us about your restaurant. We’ll email you to get started. No account or credit card needed.</p>
          <p className="mt-4 text-sm">After the trial, you pay only if you opt in. It’s $19/month per location for the first year. <Link className="font-semibold underline" to="/menu-builder/pricing">See pricing</Link></p>
        </div>
        <div className="rounded-3xl border border-teal-900/10 bg-white p-6 shadow-lg shadow-teal-950/5 md:col-start-2 md:row-span-2 md:row-start-1 sm:p-9">
          {status === "sent" ? <div role="status">
            <CheckCircle2 aria-hidden size={40} className="text-teal-700"/>
            <h2 tabIndex={-1} ref={confirmation} className="my-4 font-serif text-3xl font-bold">Request sent</h2>
            <p>We’ll follow up by email. If you have a menu PDF, you can attach it to your reply.</p>
            {confirmationSent && <p className="mt-3">We’ve also sent a confirmation to your email. Check your spam folder if you don’t see it.</p>}
          </div> : <form onSubmit={submit} className="space-y-4" onInput={() => {
            if (typing.current) return;
            typing.current = true;
            track("mb_form_start");
          }}>
            <h2 className="font-serif text-2xl font-bold">Request free setup</h2>
            <input hidden name="honeypot" autoComplete="off" />
            {fields.map(([name,label,autoComplete,type,required]) =>
              <label key={name} className="block text-sm font-semibold">{label} {!required && <span className="font-normal text-slate-600">(optional)</span>}
                <input className="mt-1 block h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base font-normal focus:outline-teal-700" name={name} type={type} required={required} autoComplete={autoComplete}
                  pattern={type === "email" ? ".+@.+\\..+" : type === "text" ? ".*\\S.*" : undefined} maxLength={name === "menu" ? 500 : name === "email" ? 254 : 120} />
              </label>)}
            <p className="text-sm text-slate-600">We’ll use these details to contact you about setup. You can send a PDF when we reply. <Link to="/policies/privacy" className="underline">Privacy policy</Link></p>
            {status !== "ready" && status !== "sending" && <p ref={failure} tabIndex={-1} role="alert" className="text-sm text-red-800">{status === "limited" ? "We’ve had several requests from your connection. Please wait a few minutes and send it again, or email" : "We couldn’t confirm your request. Please retry or email"} <a className="underline" href="mailto:info@allergyvoices.com?subject=MenuBuilder%20setup">info@allergyvoices.com</a>.</p>}
            <button disabled={status === "sending"} className="flex w-full items-center justify-center gap-2 rounded-full bg-teal-900 px-4 py-3 font-semibold text-white hover:bg-teal-800 disabled:opacity-60">{status === "sending" ? "Sending…" : "Send request"} <ArrowRight aria-hidden size={18}/></button>
          </form>}
        </div>
        <ol className="space-y-6">
          {steps.map(([Icon,title,body]) => <li key={title} className="flex gap-4">
            <Icon aria-hidden className="h-11 w-11 shrink-0 rounded-full bg-teal-100 p-2.5 text-teal-900"/>
            <div><strong>{title}</strong><p className="mt-1 text-sm leading-relaxed">{body}</p></div>
          </li>)}
        </ol>
      </Container>
    </section>
  </PageLayout>;
}
