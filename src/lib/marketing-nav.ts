export const MARKETING_NAV = [
  { to: "/discover" as const, label: "Find talent" },
  { to: "/projects" as const, label: "Projects" },
  { to: "/opportunities" as const, label: "Opportunities" },
  { to: "/stores" as const, label: "Stores" },
  { to: "/pricing" as const, label: "Pricing" },
  { to: "/faq" as const, label: "FAQ" },
] as const;

export const MARKETING_EXISTING_STORE_PROMPT =
  "Already on Kwetuu? Sign in to manage your profile or your store.";

export const MARKETING_JOIN_LABEL = "Join Kwetuu";
