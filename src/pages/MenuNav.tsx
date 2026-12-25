import { useLayoutEffect } from "react";
import { NavLink, useNavigationType } from "react-router-dom";
import { BookOpen } from "lucide-react";
import { Container } from "@/components/layout";

export function MenuNav() {
  const action = useNavigationType();
  useLayoutEffect(() => {
    if (action !== "POP") window.scrollTo({ top: 0, behavior: "instant" });
  }, [action]);

  return (
    <nav aria-label="MenuBuilder" className="border-b border-teal-900/10 pt-16 text-teal-950">
      <Container width="wide" className="flex h-16 items-center gap-3 text-sm font-semibold sm:gap-7">
        <NavLink end to="/menu-builder" className="mr-auto flex items-center gap-2 tracking-tight sm:text-lg">
          <BookOpen aria-hidden className="hidden text-teal-700 min-[365px]:block" /> MenuBuilder
        </NavLink>
        <NavLink to="/menu-builder/pricing" className="hover:underline aria-[current=page]:underline underline-offset-4">Pricing</NavLink>
        <NavLink to="/menu-builder/get-started" className="rounded-full bg-teal-900 px-3 py-2.5 text-white hover:bg-teal-800 sm:px-5">Get started</NavLink>
      </Container>
    </nav>
  );
}
