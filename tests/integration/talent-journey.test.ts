import { afterAll, beforeAll, expect, it } from "vitest";
import {
  asServiceRole,
  asUser,
  createTestUser,
  deleteTestUser,
  describeStaging,
  newId,
  sql,
} from "./helpers";

// One end-to-end pass through the talent marketplace as real people would
// use it: a talent signs up through the quick start and publishes, a hirer
// finds them, books, asks for a quote, messages, reviews, orders a custom
// piece and posts a project; an organisation posts an opportunity and the
// talent applies. Every row is removed afterwards.
describeStaging("talent marketplace journey", () => {
  const tag = newId().slice(0, 8);
  const slug = `journey-${tag}`;
  let talent: string;
  let hirer: string;
  let orgOwner: string;
  let biz: string;
  let service: string;
  let category: string;
  let projectId: string | null = null;
  let orgId: string | null = null;

  beforeAll(async () => {
    talent = await createTestUser(`journey-talent-${tag}@example.com`);
    hirer = await createTestUser(`journey-hirer-${tag}@example.com`);
    orgOwner = await createTestUser(`journey-org-${tag}@example.com`);
    const [cat] = await sql<{ slug: string }>(
      `select slug from public.talent_categories where parent_id is null order by sort_order limit 1;`,
    );
    category = cat!.slug;
  }, 60_000);

  afterAll(async () => {
    await sql(`
      do $$
      declare r record; pass int;
      begin
        delete from public.opportunity_invites where opportunity_id in (select id from public.opportunities where organisation_id in (select id from public.organisation_profiles where owner_user_id = '${orgOwner}'));
        delete from public.organisation_profiles where owner_user_id = '${orgOwner}';
        delete from public.talent_projects where owner_user_id = '${hirer}';
        delete from public.quote_broadcasts where requester_user_id = '${hirer}';
        if '${biz ?? ""}' <> '' then
          for pass in 1..4 loop
            for r in
              select c.table_name from information_schema.columns c
              join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
              where c.table_schema = 'public' and c.column_name = 'business_id'
                and t.table_type = 'BASE TABLE' and c.table_name <> 'businesses'
            loop
              begin
                execute format('delete from public.%I where business_id = %L', r.table_name, '${biz ?? ""}');
              exception when others then null;
              end;
            end loop;
          end loop;
          delete from public.businesses where id = '${biz ?? ""}';
        end if;
      exception when undefined_column or undefined_table then null;
      end $$;
    `).catch(() => {});
    for (const id of [talent, hirer, orgOwner]) if (id) await deleteTestUser(id).catch(() => {});
  }, 60_000);

  it("talent quick start: services business, tools off, setup done", async () => {
    const config = JSON.stringify({
      sellsServices: true,
      sellsProducts: false,
      tracksStock: false,
    });
    const [row] = await asUser<{ id: string }>(
      talent,
      `select public.create_business_with_owner('Journey Talent ${tag}', 'services', 'USD', '', 'Gweru', 'management', '${config}'::jsonb)::text as id;`,
    );
    biz = String(row!.id).replace(/"/g, "");
    await asUser(talent, `select public.set_business_tools_enabled('${biz}', false);`);
    await asUser(talent, `select public.mark_setup_complete('${biz}');`);
    const [b] = await sql<{ commerce_model: string; tools: boolean; setup: boolean }>(
      `select commerce_model, business_tools_enabled as tools, setup_completed_at is not null as setup from public.businesses where id = '${biz}';`,
    );
    expect(b).toEqual({ commerce_model: "services", tools: false, setup: true });
  }, 90_000);

  it("talent publishes a profile with a bookable service and shows up in Discover", async () => {
    const profile = JSON.stringify({
      slug,
      display_name: `Journey ${tag}`,
      headline: "Wedding and portrait photographer",
      bio: "I photograph weddings, families and events across the Midlands. Calm, on time and quick to deliver.",
      city: "Gweru",
      adult_confirmed: true,
      is_published: true,
    });
    const [saved] = await asUser<{ published: boolean }>(
      talent,
      `select (public.save_talent_profile('${biz}', '${profile}'::jsonb, array['${category}'], array['Portraits','Editing','Lighting'])->>'is_published')::boolean as published;`,
    );
    expect(saved!.published).toBe(true);
    const [svc] = await asUser<{ id: string }>(
      talent,
      `select public.create_service('${biz}', 'Portrait session', 'One hour shoot', null, 40, 60, 'per_session', true, true, array[]::uuid[])::text as id;`,
    );
    service = String(svc!.id);
    const [found] = await sql<{ hit: boolean }>(`
      set local role anon;
      select exists (
        select 1 from jsonb_array_elements(public.search_talent('', '${category}', 'Gweru')->'results') e
        where e->>'slug' = '${slug}'
      ) as hit;
    `);
    expect(found!.hit).toBe(true);
  }, 90_000);

  it("hirer books a slot, talent confirms and completes, hirer reviews", async () => {
    const [slot] = await sql<{ t: string | null }>(`
      set local role anon;
      select (
        select s from generate_series(1, 10) d,
          lateral jsonb_array_elements_text(public.list_public_talent_slots('${slug}', '${service}', current_date + d)) s
        order by d limit 1
      ) as t;
    `);
    expect(slot!.t).toBeTruthy();
    const [booked] = await asUser<{ id: string; status: string }>(
      hirer,
      `select r->>'booking_id' as id, r->>'status' as status from (select public.request_talent_booking('${slug}', '${service}', '${slot!.t}'::timestamptz, 'Chipo Banda', '0771234567', 'Family of four', true) as r) x;`,
    );
    expect(booked!.status).toBeTruthy();
    await asUser(
      talent,
      `select public.set_booking_status('${biz}', '${booked!.id}', 'confirmed');`,
    );
    await asUser(
      talent,
      `select public.set_booking_status('${biz}', '${booked!.id}', 'completed');`,
    );
    await asUser(
      hirer,
      `select public.submit_talent_review('${booked!.id}', 5, 'Lovely photos and very patient with the kids');`,
    );
    const [reviews] = await sql<{ count: string }>(`
      set local role anon;
      select public.get_public_talent_reviews('${slug}')->>'count' as count;
    `);
    expect(Number(reviews!.count)).toBeGreaterThanOrEqual(1);
  }, 90_000);

  it("hirer asks for a quote and both sides message in one conversation", async () => {
    const [sent] = await asUser<{ sent: string }>(
      hirer,
      `select public.request_talent_quotes(array['${slug}'], null, 'Chipo Banda', '0771234567', 'Need photos for a wedding in March', current_date + 60, true)->>'sent' as sent;`,
    );
    expect(Number(sent!.sent)).toBe(1);
    const [conv] = await asUser<{ id: string }>(
      talent,
      `select public.list_my_conversations('${biz}')->0->>'id' as id;`,
    );
    expect(conv!.id).toBeTruthy();
    await asUser(
      talent,
      `select public.send_conversation_message('${conv!.id}', 'Yes, I am free that weekend');`,
    );
    const [seen] = await asUser<{ n: number }>(
      hirer,
      `select jsonb_array_length(public.get_conversation('${conv!.id}')->'messages') as n;`,
    );
    expect(seen!.n).toBeGreaterThanOrEqual(1);
    const [requests] = await asUser<{ n: number }>(
      talent,
      `select jsonb_array_length(public.list_service_requests('${biz}')) as n;`,
    );
    expect(requests!.n).toBeGreaterThanOrEqual(1);
  }, 90_000);

  it("hirer orders a custom piece, talent prices it, hirer accepts, talent records payment", async () => {
    const [req] = await asUser<{ id: string }>(
      hirer,
      `select public.request_custom_order('${slug}', null, 'Chipo Banda', '0771234567', 'A framed print of our family photo, A3 size.', current_date + 21, 'either', true)->>'order_id' as id;`,
    );
    const orderId = req!.id;
    expect(orderId).toBeTruthy();
    await asUser(
      talent,
      `select public.quote_talent_custom_order('${orderId}', 35, 'Includes the frame');`,
    );
    await asUser(hirer, `select public.respond_my_custom_order('${orderId}', 'accept');`);
    await asUser(
      talent,
      `select public.record_talent_custom_order_payment('${orderId}', 'Paid in cash');`,
    );
    const [mine] = await asUser<{ status: string; payment: string }>(
      hirer,
      `select e->>'status' as status, e->>'payment_status' as payment from jsonb_array_elements(public.get_my_talent_custom_orders()) e where e->>'id' = '${orderId}';`,
    );
    expect(mine!.status).toBe("accepted");
    expect(mine!.payment).toBe("paid");
  }, 90_000);

  it("admin verifies the talent's identity and the public profile shows it", async () => {
    await asServiceRole(
      `select public.admin_set_talent_verification('${biz}', 'identity', true, 'Integration test', '${orgOwner}');`,
    );
    const [shown] = await sql<{ hit: boolean }>(`
      set local role anon;
      select exists (
        select 1 from jsonb_array_elements(public.get_public_talent_profile('${slug}')->'verifications') v
        where v->>'kind' = 'identity'
      ) as hit;
    `);
    expect(shown!.hit).toBe(true);
  }, 90_000);

  it("hirer posts a project, talent bids, hirer hires", async () => {
    const [project] = await asUser<{ id: string }>(
      hirer,
      `select public.save_talent_project(null, '', 'Family portrait day', 'Photos of three generations at our home in Gweru, about two hours, edited files.', '${category}', 'Gweru', 'in_person', 50, 120, 'USD', current_date + 14, null, true)::text as id;`,
    );
    projectId = project!.id;
    const [proposal] = await asUser<{ id: string }>(
      talent,
      `select public.submit_project_proposal('${projectId}', '${biz}', 'I can do this in one morning and deliver 40 edited photos within a week.', 90, '1 week')->>'proposal_id' as id;`,
    );
    await asUser(hirer, `select public.set_project_proposal_status('${proposal!.id}', 'hired');`);
    const [status] = await asUser<{ s: string }>(
      talent,
      `select e->>'status' as s from jsonb_array_elements(public.list_my_proposals('${biz}')) e where e->>'id' = '${proposal!.id}';`,
    );
    expect(status!.s).toBe("hired");
  }, 90_000);

  it("verified organisation posts an opportunity, talent applies, organisation shortlists", async () => {
    const [org] = await asUser<{ id: string }>(
      orgOwner,
      `select public.save_my_organisation('jorg-${tag}', 'Journey Arts ${tag}', 'ngo', 'We back young artists.', '', 'Gweru', 'Zimbabwe', '', true, true)->>'id' as id;`,
    );
    orgId = org!.id;
    await asServiceRole(
      `select public.admin_set_organisation_verified('${orgId}', true, 'Integration test', '${orgOwner}');`,
    );
    const [opp] = await asUser<{ id: string }>(
      orgOwner,
      `select public.save_opportunity(null, 'grant', 'Young photographer grant ${tag}', 'A grant for young photographers in the Midlands to make a new series next year.', '18 or older', 'Up to 300 USD, paid by the organisation', '${category}', 'Gweru', 'both', current_date + 30, true)::text as id;`,
    );
    const [listed] = await sql<{ hit: boolean }>(`
      set local role anon;
      select exists (
        select 1 from jsonb_array_elements(public.list_public_opportunities()->'opportunities') e
        where e->>'id' = '${opp!.id}'
      ) as hit;
    `);
    expect(listed!.hit).toBe(true);
    const [app] = await asUser<{ id: string }>(
      talent,
      `select public.apply_to_opportunity('${opp!.id}', '${biz}', 'I photograph Midlands families and want to start a street portrait series.')->>'application_id' as id;`,
    );
    await asUser(orgOwner, `select public.set_application_status('${app!.id}', 'shortlisted');`);
    const [mine] = await asUser<{ s: string }>(
      talent,
      `select e->>'status' as s from jsonb_array_elements(public.list_my_applications('${biz}')->'applications') e where e->>'id' = '${app!.id}';`,
    );
    expect(mine!.s).toBe("shortlisted");
  }, 90_000);
});
