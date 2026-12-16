-- Talent marketplace Phase 0: category tree for discovery.
-- Separate from public.categories, which holds each business's own product
-- categories. Public read; writes only through the service role / admin tools.

create table if not exists public.talent_categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.talent_categories(id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) between 2 and 80),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists talent_categories_parent_idx
  on public.talent_categories (parent_id, sort_order);

alter table public.talent_categories enable row level security;

drop policy if exists "talent categories are public" on public.talent_categories;
create policy "talent categories are public"
  on public.talent_categories for select
  to anon, authenticated
  using (is_active);

revoke all on public.talent_categories from anon, authenticated;
grant select on public.talent_categories to anon, authenticated;

insert into public.talent_categories (slug, name, sort_order)
values ('technology', 'Technology and Digital Services', 10)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('technology-website-development', 'Website development', 10),
    ('technology-mobile-app-development', 'Mobile app development', 20),
    ('technology-ai-development', 'AI development', 30),
    ('technology-software-engineering', 'Software engineering', 40),
    ('technology-ui-and-ux-design', 'UI and UX design', 50),
    ('technology-database-development', 'Database development', 60),
    ('technology-it-support', 'IT support', 70)
  ) as v(slug, name, sort_order)
where p.slug = 'technology'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('photo-video', 'Photography and Videography', 20)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('photo-video-wedding-photography', 'Wedding photography', 10),
    ('photo-video-event-photography', 'Event photography', 20),
    ('photo-video-product-photography', 'Product photography', 30),
    ('photo-video-portrait-photography', 'Portrait photography', 40),
    ('photo-video-commercial-videography', 'Commercial videography', 50),
    ('photo-video-drone-photography', 'Drone photography', 60),
    ('photo-video-video-editing', 'Video editing', 70)
  ) as v(slug, name, sort_order)
where p.slug = 'photo-video'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('design', 'Graphic and Creative Design', 30)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('design-logo-and-branding', 'Logo and branding', 10),
    ('design-flyers-and-posters', 'Flyers and posters', 20),
    ('design-social-media-graphics', 'Social media graphics', 30),
    ('design-packaging-design', 'Packaging design', 40),
    ('design-illustration', 'Illustration', 50),
    ('design-motion-graphics', 'Motion graphics', 60)
  ) as v(slug, name, sort_order)
where p.slug = 'design'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('music-entertainment', 'Music and Entertainment', 40)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('music-entertainment-musicians-and-bands', 'Musicians and bands', 10),
    ('music-entertainment-djs', 'DJs', 20),
    ('music-entertainment-mcs-and-hosts', 'MCs and hosts', 30),
    ('music-entertainment-actors-and-performers', 'Actors and performers', 40),
    ('music-entertainment-dancers', 'Dancers', 50),
    ('music-entertainment-comedians', 'Comedians', 60),
    ('music-entertainment-music-production', 'Music production', 70)
  ) as v(slug, name, sort_order)
where p.slug = 'music-entertainment'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('fashion-beauty', 'Fashion and Beauty', 50)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('fashion-beauty-makeup', 'Makeup', 10),
    ('fashion-beauty-hairstyling', 'Hairstyling', 20),
    ('fashion-beauty-barbers', 'Barbers', 30),
    ('fashion-beauty-nail-technicians', 'Nail technicians', 40),
    ('fashion-beauty-beauty-treatments', 'Beauty treatments', 50),
    ('fashion-beauty-fashion-design', 'Fashion design', 60),
    ('fashion-beauty-tailoring', 'Tailoring', 70)
  ) as v(slug, name, sort_order)
where p.slug = 'fashion-beauty'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('home-services', 'Construction and Home Services', 60)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('home-services-electricians', 'Electricians', 10),
    ('home-services-plumbers', 'Plumbers', 20),
    ('home-services-carpenters', 'Carpenters', 30),
    ('home-services-builders', 'Builders', 40),
    ('home-services-painters', 'Painters', 50),
    ('home-services-solar-installers', 'Solar installers', 60),
    ('home-services-cleaning', 'Cleaning', 70)
  ) as v(slug, name, sort_order)
where p.slug = 'home-services'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('events', 'Events and Hospitality', 70)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('events-event-planning', 'Event planning', 10),
    ('events-decor', 'Decor', 20),
    ('events-venue-hire', 'Venue hire', 30),
    ('events-ushers-and-staff', 'Ushers and staff', 40),
    ('events-equipment-hire', 'Equipment hire', 50)
  ) as v(slug, name, sort_order)
where p.slug = 'events'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('education', 'Education and Tutoring', 80)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('education-school-tutoring', 'School tutoring', 10),
    ('education-university-tutoring', 'University tutoring', 20),
    ('education-languages', 'Languages', 30),
    ('education-music-lessons', 'Music lessons', 40),
    ('education-skills-training', 'Skills training', 50)
  ) as v(slug, name, sort_order)
where p.slug = 'education'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('professional', 'Business and Professional Services', 90)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('professional-accounting-and-bookkeeping', 'Accounting and bookkeeping', 10),
    ('professional-consulting', 'Consulting', 20),
    ('professional-legal-support', 'Legal support', 30),
    ('professional-marketing', 'Marketing', 40),
    ('professional-virtual-assistance', 'Virtual assistance', 50),
    ('professional-translation', 'Translation', 60)
  ) as v(slug, name, sort_order)
where p.slug = 'professional'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('art-crafts', 'Art and Crafts', 100)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('art-crafts-painting', 'Painting', 10),
    ('art-crafts-sculpture', 'Sculpture', 20),
    ('art-crafts-jewellery', 'Jewellery', 30),
    ('art-crafts-handmade-crafts', 'Handmade crafts', 40),
    ('art-crafts-furniture-making', 'Furniture making', 50),
    ('art-crafts-culture-and-heritage', 'Culture and heritage', 60)
  ) as v(slug, name, sort_order)
where p.slug = 'art-crafts'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('food', 'Food and Catering', 110)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('food-catering', 'Catering', 10),
    ('food-private-chefs', 'Private chefs', 20),
    ('food-baking-and-cakes', 'Baking and cakes', 30),
    ('food-food-products', 'Food products', 40)
  ) as v(slug, name, sort_order)
where p.slug = 'food'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('automotive', 'Automotive and Mechanical Services', 120)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('automotive-mechanics', 'Mechanics', 10),
    ('automotive-auto-electricians', 'Auto electricians', 20),
    ('automotive-panel-beating', 'Panel beating', 30),
    ('automotive-car-detailing', 'Car detailing', 40)
  ) as v(slug, name, sort_order)
where p.slug = 'automotive'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('agri-manufacturing', 'Agriculture and Manufacturing', 130)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('agri-manufacturing-farming-services', 'Farming services', 10),
    ('agri-manufacturing-agro-products', 'Agro products', 20),
    ('agri-manufacturing-small-scale-manufacturing', 'Small-scale manufacturing', 30),
    ('agri-manufacturing-fabrication-and-welding', 'Fabrication and welding', 40)
  ) as v(slug, name, sort_order)
where p.slug = 'agri-manufacturing'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('writing-media', 'Writing and Media', 140)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('writing-media-copywriting', 'Copywriting', 10),
    ('writing-media-content-creation', 'Content creation', 20),
    ('writing-media-journalism', 'Journalism', 30),
    ('writing-media-editing-and-proofreading', 'Editing and proofreading', 40),
    ('writing-media-voice-over', 'Voice-over', 50),
    ('writing-media-podcasting', 'Podcasting', 60)
  ) as v(slug, name, sort_order)
where p.slug = 'writing-media'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('sports-fitness', 'Sports and Fitness', 150)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('sports-fitness-personal-training', 'Personal training', 10),
    ('sports-fitness-coaching', 'Coaching', 20),
    ('sports-fitness-yoga-and-wellness', 'Yoga and wellness', 30),
    ('sports-fitness-sports-teams', 'Sports teams', 40)
  ) as v(slug, name, sort_order)
where p.slug = 'sports-fitness'
on conflict (slug) do nothing;

insert into public.talent_categories (slug, name, sort_order)
values ('innovation', 'Innovation and Research', 160)
on conflict (slug) do nothing;
insert into public.talent_categories (parent_id, slug, name, sort_order)
select p.id, v.slug, v.name, v.sort_order
from public.talent_categories p,
  (values
    ('innovation-research', 'Research', 10),
    ('innovation-prototyping', 'Prototyping', 20),
    ('innovation-engineering-projects', 'Engineering projects', 30),
    ('innovation-student-innovation', 'Student innovation', 40)
  ) as v(slug, name, sort_order)
where p.slug = 'innovation'
on conflict (slug) do nothing;

