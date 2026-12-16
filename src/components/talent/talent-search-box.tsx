import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { discoverSearch } from "@/lib/talent/talent.contract";

/** Homepage entry into Discover: what you need, and where. */
export function TalentSearchBox() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");

  return (
    <form
      role="search"
      className="mt-8 rounded-2xl border border-border bg-card p-3 shadow-sm"
      onSubmit={(event) => {
        event.preventDefault();
        void navigate({
          to: "/discover",
          search: discoverSearch({ q: query.trim(), city: city.trim() }),
        });
      }}
    >
      <label htmlFor="talent-search-q" className="px-1 text-sm font-semibold">
        Who are you looking for?
      </label>
      <div className="mt-2 grid gap-2 sm:grid-cols-[2fr_1fr_auto]">
        <input
          id="talent-search-q"
          value={query}
          maxLength={80}
          placeholder="Photographer, tutor, web developer"
          className="h-11 rounded-xl border border-border bg-background px-3"
          onChange={(event) => setQuery(event.target.value)}
        />
        <input
          value={city}
          maxLength={80}
          placeholder="City"
          aria-label="City"
          className="h-11 rounded-xl border border-border bg-background px-3"
          onChange={(event) => setCity(event.target.value)}
        />
        <button
          type="submit"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground"
        >
          <Search className="size-4" aria-hidden="true" /> Search
        </button>
      </div>
    </form>
  );
}
