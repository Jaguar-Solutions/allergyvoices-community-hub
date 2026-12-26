import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpenCheck,
  ClipboardList,
  Eye,
  Gift,
  HeartHandshake,
  Search,
  Users,
} from "lucide-react";
import SEOHead from "@/components/SEOHead";
import { ROUTE_SEO } from "@/config/seo";
import { Container, PageHeader, PageLayout, Section } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProgramDisclaimer } from "@/components/restaurants/ProgramDisclaimer";
import { LaunchRollout } from "@/components/restaurants/LaunchRollout";

const OPTIONS = [
  {
    icon: ClipboardList,
    title: "Free directory listing",
    price: "Free, now and later",
    body: "A public profile that describes how your restaurant handles allergy requests, in your own words.",
    you: "You fill in a survey of about 5–7 minutes. We publish it only with your permission.",
    action: { label: "Add your restaurant", to: "/restaurants/participate" },
    more: { label: "How listing works", to: "/restaurants#how-it-works" },
  },
  {
    icon: BookOpenCheck,
    title: "MenuBuilder",
    price: "Free setup and first 60 days, then $19/month per location for the first year, only if you opt in",
    body: "An interactive menu where guests pick their allergens and see what each dish contains. We build it from your PDF or menu link.",
    you: "Your kitchen supplies and confirms all the allergen information. No credit card needed to start.",
    action: { label: "See MenuBuilder", to: "/menu-builder" },
    more: { label: "Pricing", to: "/menu-builder/pricing" },
  },
];

const BENEFITS = [
  {
    icon: Gift,
    title: "Free listing",
    body: "There is no fee to participate, now or later. This is a community resource, not a paid placement.",
  },
  {
    icon: Search,
    title: "Increased visibility",
    body: "Families searching for places they can eat will find your restaurant in our public directory.",
  },
  {
    icon: HeartHandshake,
    title: "Show your commitment",
    body: "Share what you already do for guests with food allergies, in your own words.",
  },
  {
    icon: Users,
    title: "Reach allergy families",
    body: "Food allergy families are actively looking for restaurants willing to clearly explain their practices.",
  },
];

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Complete the survey",
    body: "About 5–7 minutes on how your restaurant handles allergy requests today. Required questions are clearly marked. Everything else is optional, and there are no wrong answers.",
  },
  {
    step: "2",
    title: "We review your submission",
    body: "A person reads every submission before anything goes live. We are checking that it is clear and complete — not grading it, and not inspecting you.",
  },
  {
    step: "3",
    title: "We publish it with your permission",
    body: "Nothing appears publicly unless you said we could. If you asked us to check with you first, we will. Your contact details are never published.",
  },
  {
    step: "4",
    title: "Send changes any time",
    body: "Practices change. Use the update link on your listing whenever something is different. We check the change with you before families see it.",
  },
];

const ProgramLanding = () => (
  <PageLayout>
    <SEOHead {...ROUTE_SEO["/restaurants"]} />
    <PageHeader
      eyebrow="For restaurants"
      title="Options for restaurants"
      intro="Two ways to tell families with food allergies what you serve and how you prepare it. Choose either, or both. They are separate."
      breadcrumbs={[{ label: "Restaurants" }]}
    />

    {/* The paid service appears on this page because only restaurants come
        here. It is never part of a listing or the directory's results; elsewhere it is only named in the menu for restaurants. */}
    <Section>
      <Container width="default">
        <ul className="grid gap-5 md:grid-cols-2">
          {OPTIONS.map((option) => (
            <li key={option.title} className="flex flex-col rounded-2xl border border-border bg-background p-6 md:p-8">
              <option.icon className="h-7 w-7 text-primary" aria-hidden="true" />
              <h2 className="mt-4 font-poppins text-xl font-bold text-foreground md:text-2xl">
                {option.title}
              </h2>
              <p className="mt-1 font-inter font-semibold text-foreground">{option.price}</p>
              <p className="mt-3 font-inter leading-relaxed text-muted-foreground">{option.body}</p>
              <p className="mt-3 font-inter leading-relaxed text-muted-foreground">{option.you}</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 pt-6">
                <Button asChild size="lg">
                  <Link to={option.action.to}>{option.action.label}</Link>
                </Button>
                <Link
                  to={option.more.to}
                  className="inline-flex min-h-11 items-center font-inter font-semibold text-primary underline underline-offset-4"
                >
                  {option.more.label}
                </Link>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-3xl font-inter leading-relaxed text-foreground">
          <strong>Neither affects the other.</strong> You can be listed without
          MenuBuilder and use MenuBuilder without a listing. Restaurants that
          pay for MenuBuilder get no badge, better placement or other
          difference in the directory.
        </p>
      </Container>
    </Section>

    <Section spacing="sm" className="pt-0 md:pt-0">
      <Container width="default">
        <div className="max-w-2xl space-y-5 font-inter text-lg leading-relaxed text-foreground">
          <h2 className="font-poppins text-2xl font-bold text-foreground md:text-3xl">
            About the free directory
          </h2>
          <p>
            The Restaurant Allergy Transparency Program is a public directory
            of restaurants that voluntarily share how they handle food
            allergies.
          </p>
          <p>
            This is <strong>not</strong> a certification, an inspection, or a
            grade. We do not visit, test, score, or approve restaurants. We
            publish what a restaurant tells us about its own practices, in its
            own words, so families can ask better questions.
          </p>
        </div>
      </Container>
    </Section>

    <Section tone="subtle">
      <Container width="default">
        <h2 className="font-poppins text-2xl font-bold text-foreground md:text-3xl">
          What listed restaurants get
        </h2>
        <ul className="mt-8 grid gap-4 md:grid-cols-2">
          {BENEFITS.map((benefit) => (
            <li key={benefit.title}>
              <Card className="h-full">
                <CardContent className="flex gap-4 p-6">
                  <benefit.icon
                    className="mt-0.5 h-6 w-6 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="font-poppins font-semibold text-foreground">
                      {benefit.title}
                    </h3>
                    <p className="mt-1 font-inter text-sm leading-relaxed text-muted-foreground">
                      {benefit.body}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </Container>
    </Section>

    <Section id="how-it-works">
      <Container width="default">
        <h2 className="font-poppins text-2xl font-bold text-foreground md:text-3xl">
          How listing works
        </h2>
        <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS.map((item) => (
            <li key={item.step} className="space-y-3">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 font-poppins font-bold text-primary"
                aria-hidden="true"
              >
                {item.step}
              </span>
              <h3 className="font-poppins font-semibold text-foreground">
                {item.title}
              </h3>
              <p className="font-inter text-sm leading-relaxed text-muted-foreground">
                {item.body}
              </p>
            </li>
          ))}
        </ol>
      </Container>
    </Section>

    <LaunchRollout />

    <Section tone="primary-soft">
      <Container width="narrow">
        <div className="space-y-6 text-center">
          <Eye className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
          <h2 className="font-poppins text-2xl font-bold text-foreground md:text-3xl">
            Ready to add your restaurant?
          </h2>
          <p className="font-inter leading-relaxed text-muted-foreground">
            The survey takes about 5–7 minutes. Participation and your public
            listing are completely free. Your answers save as you go, so you
            can stop and come back.
          </p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link to="/restaurants/participate">
                Participate
                <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/restaurants/directory">Browse the directory</Link>
            </Button>
          </div>
        </div>
      </Container>
    </Section>

    <Section spacing="sm">
      <Container width="narrow">
        <ProgramDisclaimer />
      </Container>
    </Section>
  </PageLayout>
);

export default ProgramLanding;
