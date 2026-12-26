import { Link, NavLink } from "react-router-dom";
import { Container } from "@/components/layout";
import logoImage from "@/assets/allergy-voices-logo.png";

export const DEMO_URL = "https://allergyvoices.com/menus/r/hearth-and-table";

const linkClass = "inline-flex min-h-11 items-center underline-offset-4 hover:underline aria-[current=page]:underline";

/**
 * The only header on the MenuBuilder pages. The family site's menu is left
 * out: someone deciding about a menu for their restaurant needs these links,
 * and the logo and footer still lead to everything else.
 */
export function MenuNav() {
  return (
    <header className="border-b border-teal-900/10 bg-white text-teal-950">
      <Container width="wide" className="flex flex-wrap items-center gap-x-3 py-2 text-sm font-semibold sm:gap-x-7">
        <Link to="/" className="flex min-h-11 items-center border-r border-teal-900/20 pr-3 sm:pr-5">
          <img src={logoImage} alt="AllergyVoices home" width="180" height="67" className="h-7 w-auto sm:h-9" />
        </Link>
        <nav aria-label="MenuBuilder" className="contents">
          <NavLink end to="/menu-builder" className={`${linkClass} mr-auto tracking-tight sm:text-lg`}>MenuBuilder</NavLink>
          {/* Phones: the rest goes on a second row, in the same order. */}
          <span className="h-0 w-full sm:hidden" aria-hidden="true" />
          <a href={DEMO_URL} className={`${linkClass} mr-3 sm:mr-0`}>Live demo</a>
          <NavLink to="/menu-builder/pricing" className={`${linkClass} mr-auto sm:mr-0`}>Pricing</NavLink>
          <NavLink to="/menu-builder/get-started" className="inline-flex min-h-11 items-center rounded-full bg-teal-900 px-4 text-white hover:bg-teal-800 sm:px-5">Get started</NavLink>
        </nav>
      </Container>
    </header>
  );
}
