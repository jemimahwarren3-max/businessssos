// Talent marketplace category tree (Phase 0 seed). The database table
// public.talent_categories is the source of truth at runtime; this list is the
// seed and is checked against the migration by tests/talent-categories.test.ts.
export type TalentCategorySeed = {
  slug: string;
  name: string;
  subcategories: { slug: string; name: string }[];
};

const sub = (parent: string, names: string[]) =>
  names.map((name) => ({
    slug: `${parent}-${name
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")}`,
    name,
  }));

export const TALENT_CATEGORIES: TalentCategorySeed[] = [
  {
    slug: "technology",
    name: "Technology and Digital Services",
    subcategories: sub("technology", [
      "Website development",
      "Mobile app development",
      "AI development",
      "Software engineering",
      "UI and UX design",
      "Database development",
      "IT support",
    ]),
  },
  {
    slug: "photo-video",
    name: "Photography and Videography",
    subcategories: sub("photo-video", [
      "Wedding photography",
      "Event photography",
      "Product photography",
      "Portrait photography",
      "Commercial videography",
      "Drone photography",
      "Video editing",
    ]),
  },
  {
    slug: "design",
    name: "Graphic and Creative Design",
    subcategories: sub("design", [
      "Logo and branding",
      "Flyers and posters",
      "Social media graphics",
      "Packaging design",
      "Illustration",
      "Motion graphics",
    ]),
  },
  {
    slug: "music-entertainment",
    name: "Music and Entertainment",
    subcategories: sub("music-entertainment", [
      "Musicians and bands",
      "DJs",
      "MCs and hosts",
      "Actors and performers",
      "Dancers",
      "Comedians",
      "Music production",
    ]),
  },
  {
    slug: "fashion-beauty",
    name: "Fashion and Beauty",
    subcategories: sub("fashion-beauty", [
      "Makeup",
      "Hairstyling",
      "Barbers",
      "Nail technicians",
      "Beauty treatments",
      "Fashion design",
      "Tailoring",
    ]),
  },
  {
    slug: "home-services",
    name: "Construction and Home Services",
    subcategories: sub("home-services", [
      "Electricians",
      "Plumbers",
      "Carpenters",
      "Builders",
      "Painters",
      "Solar installers",
      "Cleaning",
    ]),
  },
  {
    slug: "events",
    name: "Events and Hospitality",
    subcategories: sub("events", [
      "Event planning",
      "Decor",
      "Venue hire",
      "Ushers and staff",
      "Equipment hire",
    ]),
  },
  {
    slug: "education",
    name: "Education and Tutoring",
    subcategories: sub("education", [
      "School tutoring",
      "University tutoring",
      "Languages",
      "Music lessons",
      "Skills training",
    ]),
  },
  {
    slug: "professional",
    name: "Business and Professional Services",
    subcategories: sub("professional", [
      "Accounting and bookkeeping",
      "Consulting",
      "Legal support",
      "Marketing",
      "Virtual assistance",
      "Translation",
    ]),
  },
  {
    slug: "art-crafts",
    name: "Art and Crafts",
    subcategories: sub("art-crafts", [
      "Painting",
      "Sculpture",
      "Jewellery",
      "Handmade crafts",
      "Furniture making",
      "Culture and heritage",
    ]),
  },
  {
    slug: "food",
    name: "Food and Catering",
    subcategories: sub("food", ["Catering", "Private chefs", "Baking and cakes", "Food products"]),
  },
  {
    slug: "automotive",
    name: "Automotive and Mechanical Services",
    subcategories: sub("automotive", [
      "Mechanics",
      "Auto electricians",
      "Panel beating",
      "Car detailing",
    ]),
  },
  {
    slug: "agri-manufacturing",
    name: "Agriculture and Manufacturing",
    subcategories: sub("agri-manufacturing", [
      "Farming services",
      "Agro products",
      "Small-scale manufacturing",
      "Fabrication and welding",
    ]),
  },
  {
    slug: "writing-media",
    name: "Writing and Media",
    subcategories: sub("writing-media", [
      "Copywriting",
      "Content creation",
      "Journalism",
      "Editing and proofreading",
      "Voice-over",
      "Podcasting",
    ]),
  },
  {
    slug: "sports-fitness",
    name: "Sports and Fitness",
    subcategories: sub("sports-fitness", [
      "Personal training",
      "Coaching",
      "Yoga and wellness",
      "Sports teams",
    ]),
  },
  {
    slug: "innovation",
    name: "Innovation and Research",
    subcategories: sub("innovation", [
      "Research",
      "Prototyping",
      "Engineering projects",
      "Student innovation",
    ]),
  },
];
