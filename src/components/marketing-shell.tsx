import { Link } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { Hint } from "@/components/ui/hint";
import { BRAND } from "@/lib/brand";
import { MARKETING_JOIN_LABEL, MARKETING_NAV } from "@/lib/marketing-nav";
import { discoverSearch, projectsSearch } from "@/lib/talent/talent.contract";
import { opportunitiesSearch } from "@/lib/talent/opportunities.contract";

export function MarketingShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="marketplace-theme min-h-screen overflow-x-clip">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between gap-4 px-5">
          <Logo to="/" />
          <nav className="hidden items-center gap-8 text-[15px] md:flex">
            {MARKETING_NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="text-muted-foreground transition-colors hover:text-foreground"
                activeProps={{ className: "font-semibold text-foreground" }}
              >
                {item.label}
              </Link>
            ))}
            <Link
              to="/auth"
              search={{ mode: "signin" }}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              Sign in
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="rounded-full bg-primary px-5 py-2.5 font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5"
            >
              {MARKETING_JOIN_LABEL}
            </Link>
          </nav>
          <Hint tip={menuOpen ? "Close menu" : "Open menu"}>
            <button
              type="button"
              className="p-2 md:hidden"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </Hint>
        </div>
        {menuOpen ? (
          <div className="border-t px-5 pb-6 pt-3 md:hidden">
            {MARKETING_NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className="block border-b border-border py-4 text-lg"
              >
                {item.label}
              </Link>
            ))}
            <Link
              to="/auth"
              search={{ mode: "signin" }}
              onClick={() => setMenuOpen(false)}
              className="block py-3 text-muted-foreground"
            >
              Sign in
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              onClick={() => setMenuOpen(false)}
              className="mt-4 block rounded-full bg-primary py-3.5 text-center font-semibold text-primary-foreground"
            >
              {MARKETING_JOIN_LABEL}
            </Link>
          </div>
        ) : null}
      </header>
      <main>{children}</main>
      <footer className="mt-24 bg-ink text-sand">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-4">
          <div className="md:col-span-2">
            <p className="font-display text-3xl text-background">{BRAND.name}</p>
            <p className="mt-3 max-w-sm text-sand/80">
              &ldquo;Kwetuu&rdquo; means <em>our home</em>. Find and book Zimbabwean talent, post a
              project, share an opportunity, or shop from independent stores. Payments are agreed
              directly between you and the person you hire.
            </p>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-semibold text-background">Hire and book</p>
            <Link to="/discover" search={discoverSearch()} className="block hover:text-background">
              Find talent
            </Link>
            <Link to="/projects" search={projectsSearch()} className="block hover:text-background">
              Projects
            </Link>
            <Link
              to="/opportunities"
              search={opportunitiesSearch()}
              className="block hover:text-background"
            >
              Opportunities
            </Link>
            <Link to="/stores" className="block hover:text-background">
              Browse stores
            </Link>
            <Link to="/features" className="block hover:text-background">
              How shopping works
            </Link>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-semibold text-background">Talent and sellers</p>
            <Link to="/auth" search={{ mode: "signin" }} className="block hover:text-background">
              Sign in
            </Link>
            <Link to="/auth" search={{ mode: "signup" }} className="block hover:text-background">
              {MARKETING_JOIN_LABEL}
            </Link>
            <Link to="/templates" className="block hover:text-background">
              Store designs
            </Link>
            <Link to="/pricing" className="block hover:text-background">
              Pricing
            </Link>
            <Link to="/download" className="block hover:text-background">
              Android app
            </Link>
            <Link to="/about" className="block hover:text-background">
              About
            </Link>
            <Link to="/privacy" className="block hover:text-background">
              Privacy
            </Link>
            <Link to="/terms" className="block hover:text-background">
              Terms
            </Link>
          </div>
        </div>
        <p className="border-t border-sand/15 py-5 text-center text-sm text-sand/60">
          © {new Date().getFullYear()} {BRAND.name} · Talent profiles at {BRAND.domain}/talent
        </p>
      </footer>
    </div>
  );
}
