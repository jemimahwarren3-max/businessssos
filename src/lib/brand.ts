export const BRAND = {
  name: "Kwetuu",
  domain: "mykwetuu.com",
  appUrl: "https://mykwetuu.com",
  /** House mark and PWA theme, matches public/kwetuu-logo.png */
  themeColor: "#AF513D",
  markOn: "#FFFFFF",
} as const;

/** Document title suffix for app and legal pages. */
export function pageTitle(page: string): string {
  return `${page} | ${BRAND.name}`;
}

export const HOME_SEO = {
  title: "Kwetuu | Find, book and hire Zimbabwean talent",
  description:
    "Find photographers, designers, developers, musicians, tutors, caterers and more across Zimbabwe. Book them, ask for a quote, post a project or share an opportunity. Independent stores sell here too.",
  ogDescription:
    "A Zimbabwe-first talent marketplace: profiles, bookings, quotes, projects and opportunities in one place.",
} as const;
