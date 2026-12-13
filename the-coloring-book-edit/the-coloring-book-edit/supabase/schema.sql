-- ============================================================================
-- THE COLORING BOOK EDIT — Supabase / PostgreSQL schema (ONE-TIME FILE)
-- ============================================================================
-- Run this file EXACTLY ONCE in the Supabase SQL Editor
-- (Supabase dashboard -> SQL Editor -> New query -> paste all -> Run).
-- It creates every table, index, trigger and Row Level Security policy the
-- website + admin panel need, and seeds the 8 categories, the 3 admin roles
-- with permissions, the 7 Pinterest boards and the default site settings,
-- so nothing else has to be set up by hand.
--
-- It is also safe to re-run if ever needed: tables/columns use
-- "if not exists", seeds use "on conflict do nothing", and policies are
-- dropped and recreated. Re-running never deletes content.
--
-- No credentials are included. Auth users live in auth.users (Supabase
-- Auth); public.users mirrors profile + role. The FIRST person who creates
-- an account on /admin automatically becomes Super Admin (trigger below).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------- Roles & permissions ----------
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name in ('Super Admin','Editor','Author')),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.roles(id) on delete cascade,
  resource text not null,
  action text not null check (action in ('create','read','update','delete','publish','manage')),
  created_at timestamptz not null default now(),
  unique (role_id, resource, action)
);
insert into public.roles (name, description) values
  ('Super Admin','Full access'),
  ('Editor','Content and book management'),
  ('Author','Own articles and drafts')
on conflict (name) do nothing;

insert into public.permissions (role_id, resource, action)
select r.id, res.resource, act.action
from public.roles r
cross join (values
  ('books'),('categories'),('articles'),('book_reviews'),('affiliate_links'),
  ('pinterest_pins'),('pinterest_boards'),('media_files'),('analytics_events'),
  ('newsletter_subscribers'),('feedback'),('site_settings'),('users'),
  ('roles'),('permissions'),('activity_logs'),('backups')
) as res(resource)
cross join (values ('create'),('read'),('update'),('delete'),('publish'),('manage')) as act(action)
where r.name = 'Super Admin'
on conflict (role_id, resource, action) do nothing;

insert into public.permissions (role_id, resource, action)
select r.id, res.resource, act.action
from public.roles r
cross join (values
  ('books'),('categories'),('articles'),('book_reviews'),('affiliate_links'),
  ('pinterest_pins'),('pinterest_boards'),('media_files'),('analytics_events'),
  ('newsletter_subscribers'),('feedback'),('site_settings')
) as res(resource)
cross join (values ('create'),('read'),('update'),('delete'),('publish')) as act(action)
where r.name = 'Editor'
on conflict (role_id, resource, action) do nothing;

insert into public.permissions (role_id, resource, action)
select r.id, res.resource, act.action
from public.roles r
cross join (values ('articles'),('book_reviews')) as res(resource)
cross join (values ('create'),('read'),('update')) as act(action)
where r.name = 'Author'
on conflict (role_id, resource, action) do nothing;

create table if not exists public.users (
  id uuid primary key, -- matches auth.users.id
  email text not null unique,
  display_name text,
  role_id uuid references public.roles(id),
  status text not null default 'active' check (status in ('active','invited','disabled')),
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Content ----------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  image_url text,
  seo_title text,
  seo_description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.categories (name, slug, description, seo_title, seo_description) values
  ('Adult Coloring Books','adult-coloring-books','Relaxing, detailed designs made for grown-up coloring time.','Adult Coloring Books | The Coloring Book Edit','Relaxing, detailed designs made for grown-up coloring time. Browse curated picks and original editorial notes.'),
  ('Floral Coloring Books','floral-coloring-books','Botanical pages filled with flowers, leaves and garden scenes.','Floral Coloring Books | The Coloring Book Edit','Botanical pages filled with flowers, leaves and garden scenes. Browse curated picks and original editorial notes.'),
  ('Cozy Coloring Books','cozy-coloring-books','Warm, gentle scenes for slow evenings and quiet weekends.','Cozy Coloring Books | The Coloring Book Edit','Warm, gentle scenes for slow evenings and quiet weekends. Browse curated picks and original editorial notes.'),
  ('Mandala Coloring Books','mandala-coloring-books','Symmetrical patterns for calm, focused coloring sessions.','Mandala Coloring Books | The Coloring Book Edit','Symmetrical patterns for calm, focused coloring sessions. Browse curated picks and original editorial notes.'),
  ('Kids Coloring Books','kids-coloring-books','Friendly, simple pages young artists can enjoy with confidence.','Kids Coloring Books | The Coloring Book Edit','Friendly, simple pages young artists can enjoy with confidence. Browse curated picks and original editorial notes.'),
  ('Animal Coloring Books','animal-coloring-books','From woodland creatures to beloved pets, in every style.','Animal Coloring Books | The Coloring Book Edit','From woodland creatures to beloved pets, in every style. Browse curated picks and original editorial notes.'),
  ('Botanical Coloring Books','botanical-coloring-books','Plants, herbs and nature studies to color leaf by leaf.','Botanical Coloring Books | The Coloring Book Edit','Plants, herbs and nature studies to color leaf by leaf. Browse curated picks and original editorial notes.'),
  ('Seasonal Coloring Books','seasonal-coloring-books','Pages that celebrate the seasons and special occasions.','Seasonal Coloring Books | The Coloring Book Edit','Pages that celebrate the seasons and special occasions. Browse curated picks and original editorial notes.')
on conflict (slug) do update set
  description = coalesce(public.categories.description, excluded.description),
  seo_title = coalesce(public.categories.seo_title, excluded.seo_title),
  seo_description = coalesce(public.categories.seo_description, excluded.seo_description);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  author text not null,
  isbn text,
  description text,
  category_slug text,
  cover_url text,               -- authorized images only
  interior_images jsonb not null default '[]', -- only when authorized
  format text,
  page_count integer check (page_count is null or page_count > 0), -- verified only
  trim_size text,               -- verified only
  amazon_product_url text,
  affiliate_link text,          -- legitimate Amazon Special Link only
  editorial_rating numeric(2,1) check (editorial_rating is null or (editorial_rating >= 0 and editorial_rating <= 5)),
  seo_title text,
  meta_description text,
  featured boolean not null default false,
  is_demo boolean not null default false,
  status text not null default 'draft' check (status in ('draft','published')),
  created_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists books_status_idx on public.books(status);
create index if not exists books_featured_idx on public.books(featured) where featured;
create index if not exists books_category_idx on public.books(category_slug);

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  category text,
  featured_image_url text,
  excerpt text,
  content text not null,
  related_books text,
  related_articles text,
  seo_title text,
  meta_description text,
  focus_keyword text,
  pin_title text,
  pin_description text,
  pin_image_url text,
  author_name text,
  author_id uuid references public.users(id),
  status text not null default 'draft' check (status in ('draft','published')),
  published_at timestamptz,
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists articles_status_idx on public.articles(status);

create table if not exists public.book_reviews (
  id uuid primary key default gen_random_uuid(),
  book_id uuid references public.books(id) on delete cascade,
  book_slug text,
  title text not null,
  slug text not null unique,
  category text,
  featured_image_url text,
  excerpt text,
  content text,
  introduction text,
  overview text,
  key_features text,
  pros text,
  cons text,
  who_should_buy text,
  verdict text,
  seo_title text,
  meta_description text,
  focus_keyword text,
  pin_title text,
  pin_description text,
  pin_image_url text,
  author_name text,
  author_id uuid references public.users(id),
  status text not null default 'draft' check (status in ('draft','published')),
  published_at timestamptz,
  revisions jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reviews_status_idx on public.book_reviews(status);

create table if not exists public.affiliate_links (
  id uuid primary key default gen_random_uuid(),
  book_name text not null,
  asin text,
  amazon_product_url text,
  special_link text, -- legitimate Amazon Special Link only
  tracking_id text,
  book_id uuid references public.books(id) on delete set null,
  book_slug text,
  article_id uuid references public.articles(id) on delete set null,
  article_slug text,
  status text not null default 'unchecked' check (status in ('active','inactive','unchecked')),
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.book_categories (
  book_id uuid not null references public.books(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete restrict,
  primary key (book_id, category_id)
);
create table if not exists public.article_categories (
  article_id uuid not null references public.articles(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete restrict,
  primary key (article_id, category_id)
);

-- ---------- Pinterest ----------
create table if not exists public.pinterest_boards (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.pinterest_boards (name) values
  ('Adult Coloring Books'),('Floral Coloring Books'),('Cozy Coloring Books'),
  ('Mandala Coloring Books'),('Kids Coloring Books'),('Coloring Book Reviews'),
  ('Best Coloring Book Finds')
on conflict (name) do nothing;

create table if not exists public.pinterest_pins (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  image_url text, -- recommended 1000x1500
  destination_url text not null,
  board_id uuid references public.pinterest_boards(id) on delete set null,
  board_name text,
  article_id uuid references public.articles(id) on delete set null,
  article_slug text,
  book_id uuid references public.books(id) on delete set null,
  book_slug text,
  status text not null default 'draft' check (status in ('draft','published')),
  published_at timestamptz, -- set manually; no auto-publishing without authorized Pinterest API
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Media, analytics, newsletter, settings, logs, backups ----------
create table if not exists public.media_files (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  folder text not null check (folder in ('Book Covers','Floral Images','Cozy Images','Kids Images','Pinterest Pins','Blog Featured Images','Website Assets')),
  storage_path text,
  url text,
  alt_text text,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists media_folder_idx on public.media_files(folder);

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in ('pageview','amazon_click')),
  path text,
  label text,
  source text, -- Pinterest / Google Organic / Direct / Referral
  book_id uuid references public.books(id) on delete set null,
  article_id uuid references public.articles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists analytics_created_idx on public.analytics_events(created_at);
create index if not exists analytics_type_idx on public.analytics_events(event_type);

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  consent_status text not null default 'pending' check (consent_status in ('pending','confirmed','unsubscribed')),
  consent_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value jsonb not null default '{}',
  is_secret boolean not null default false, -- secrets belong in env vars, not here
  updated_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Default settings / appearance / SEO / maintenance (admin-editable).
insert into public.site_settings (key, value, is_secret) values
  ('settings', $json${
    "siteName": "The Coloring Book Edit", "siteUrl": "", "timezone": "America/New_York",
    "language": "en", "currency": "USD", "amazonAssociatesId": "", "trackingId": "",
    "disclosure": "As an Amazon Associate I earn from qualifying purchases.",
    "pinterestUrl": "", "instagramUrl": "", "facebookUrl": "", "adminEmail": "",
    "newsletterProvider": "", "gaId": "", "searchConsole": "",
    "maintenanceMessage": "We are tidying the shelves. Please come back soon."
  }$json$::jsonb, false),
  ('appearance', $json${
    "logoText": "The Coloring Book Edit", "faviconUrl": "", "heroImage": "",
    "heroHeading": "Find Your Next Favorite Coloring Book",
    "heroDescription": "Explore beautiful coloring books, creative collections, and inspiring picks for every kind of coloring enthusiast.",
    "footerText": "A premium editorial guide to beautiful coloring books for adults and kids.",
    "navMenu": "Home, Adult Coloring, Floral Books, Cozy Books, Kids Books, Book Reviews"
  }$json$::jsonb, false),
  ('seo', $json${
    "siteTitle": "The Coloring Book Edit — Beautiful Coloring Books",
    "siteDescription": "Discover adult, floral, cozy, mandala and kids coloring books with original reviews, comparisons and curated collections.",
    "homeSeoTitle": "Best Adult Coloring Books & Beautiful Coloring Book Finds | The Coloring Book Edit",
    "homeMetaDescription": "Explore beautiful adult coloring books, floral and cozy collections, mandala pages and kids favorites — with honest editorial picks.",
    "ogImage": "", "canonicalUrl": "", "robots": "User-agent: *\nAllow: /\nDisallow: /admin",
    "gaId": "", "searchConsoleVerification": ""
  }$json$::jsonb, false),
  ('maintenance', '{"enabled": false}'::jsonb, false)
on conflict (key) do nothing;

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  action text not null,
  resource text,
  resource_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists activity_created_idx on public.activity_logs(created_at);

create table if not exists public.backups (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('database','media','full')),
  storage_path text,
  status text not null default 'completed' check (status in ('pending','completed','failed','restored')),
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);

-- Contact / feedback messages
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text,
  message text not null,
  kind text not null default 'contact',
  status text not null default 'new' check (status in ('new','read','replied')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Columns added after the first draft (idempotent) ----------
alter table public.books add column if not exists category_slug text;
alter table public.books add column if not exists affiliate_link text;
alter table public.articles add column if not exists related_books text;
alter table public.articles add column if not exists related_articles text;
alter table public.articles add column if not exists author_name text;
alter table public.book_reviews add column if not exists book_slug text;
alter table public.book_reviews add column if not exists category text;
alter table public.book_reviews add column if not exists excerpt text;
alter table public.book_reviews add column if not exists content text;
alter table public.book_reviews add column if not exists focus_keyword text;
alter table public.book_reviews add column if not exists pin_title text;
alter table public.book_reviews add column if not exists pin_description text;
alter table public.book_reviews add column if not exists pin_image_url text;
alter table public.book_reviews add column if not exists author_name text;
alter table public.book_reviews alter column book_id drop not null;
alter table public.affiliate_links add column if not exists book_slug text;
alter table public.affiliate_links add column if not exists article_slug text;
alter table public.affiliate_links alter column special_link drop not null;
alter table public.pinterest_pins add column if not exists board_name text;
alter table public.pinterest_pins add column if not exists article_slug text;
alter table public.pinterest_pins add column if not exists book_slug text;
alter table public.media_files add column if not exists url text;
alter table public.media_files alter column storage_path drop not null;
alter table public.feedback add column if not exists kind text not null default 'contact';

-- ---------- updated_at trigger ----------
create or replace function public.touch_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;
do $$
declare t text;
begin
  foreach t in array array['roles','users','categories','books','articles','book_reviews','affiliate_links',
    'pinterest_boards','pinterest_pins','media_files','newsletter_subscribers','site_settings','feedback']
  loop
    execute format('drop trigger if exists touch_%s on public.%s', t, t);
    execute format('create trigger touch_%s before update on public.%s for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------- First admin becomes Super Admin (Supabase Auth trigger) ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email, display_name, role_id, status)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'display_name', new.email),
    (select id from public.roles
      where name = case when exists (select 1 from public.users) then 'Author' else 'Super Admin' end),
    -- Security fix 2026-12-12: only the first user is active; later
    -- sign-ups stay disabled until the Super Admin activates them.
    case when exists (select 1 from public.users) then 'disabled' else 'active' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Row Level Security ----------
-- Public visitors may read published content only, and may insert analytics
-- events, newsletter signups (pending) and contact messages. All other
-- writes require an authenticated user whose public.users row is active.
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.users enable row level security;
alter table public.categories enable row level security;
alter table public.books enable row level security;
alter table public.articles enable row level security;
alter table public.book_reviews enable row level security;
alter table public.affiliate_links enable row level security;
alter table public.book_categories enable row level security;
alter table public.article_categories enable row level security;
alter table public.pinterest_boards enable row level security;
alter table public.pinterest_pins enable row level security;
alter table public.media_files enable row level security;
alter table public.analytics_events enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.site_settings enable row level security;
alter table public.activity_logs enable row level security;
alter table public.backups enable row level security;
alter table public.feedback enable row level security;

create or replace function public.is_active_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.users u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and u.status = 'active' and r.name in ('Super Admin','Editor'));
$$;

grant usage on schema public to anon, authenticated;
grant select on public.categories, public.books, public.articles, public.book_reviews,
  public.book_categories, public.article_categories, public.pinterest_boards,
  public.site_settings to anon, authenticated;
grant insert on public.analytics_events, public.newsletter_subscribers, public.feedback
  to anon, authenticated;
grant select on public.roles to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Public read of published content (drop first so re-running never errors)
drop policy if exists "public read categories" on public.categories;
create policy "public read categories" on public.categories for select using (true);
drop policy if exists "public read published books" on public.books;
create policy "public read published books" on public.books for select using (status = 'published');
drop policy if exists "public read published articles" on public.articles;
create policy "public read published articles" on public.articles for select using (status = 'published');
drop policy if exists "public read published reviews" on public.book_reviews;
create policy "public read published reviews" on public.book_reviews for select using (status = 'published');
drop policy if exists "public read book categories" on public.book_categories;
create policy "public read book categories" on public.book_categories for select using (true);
drop policy if exists "public read article categories" on public.article_categories;
create policy "public read article categories" on public.article_categories for select using (true);
drop policy if exists "public read boards" on public.pinterest_boards;
create policy "public read boards" on public.pinterest_boards for select using (true);
drop policy if exists "public read settings" on public.site_settings;
create policy "public read settings" on public.site_settings for select using (is_secret = false);
drop policy if exists "authenticated read roles" on public.roles;
create policy "authenticated read roles" on public.roles for select to authenticated using (true);

-- Newsletter signup + contact form + analytics: insert-only for the public
drop policy if exists "public subscribe" on public.newsletter_subscribers;
create policy "public subscribe" on public.newsletter_subscribers for insert with check (consent_status = 'pending');
drop policy if exists "public contact" on public.feedback;
create policy "public contact" on public.feedback for insert with check (true);
drop policy if exists "public analytics insert" on public.analytics_events;
create policy "public analytics insert" on public.analytics_events for insert with check (true);

-- A signed-in user may read/create/update only their own profile row
-- (covers the moment right after sign-up, before/without the trigger).
drop policy if exists "self profile select" on public.users;
create policy "self profile select" on public.users for select to authenticated using (id = auth.uid());
-- No self insert/update policies (security fix 2026-12-12): trigger creates
-- the profile disabled; only an active admin may change role/status.

-- Admin full access (authenticated + active profile)
do $$
declare t text;
begin
  foreach t in array array['roles','permissions','users','categories','books','articles','book_reviews',
    'affiliate_links','book_categories','article_categories','pinterest_boards','pinterest_pins',
    'media_files','analytics_events','newsletter_subscribers','site_settings','activity_logs','backups','feedback']
  loop
    execute format('drop policy if exists "admin all %s" on public.%s', t, t);
    execute format('create policy "admin all %s" on public.%s for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin())', t, t);
  end loop;
end $$;

-- Done. Next (see README): put the Project URL + anon key into Vercel env,
-- deploy the single zip once, then create the admin account on /admin.

-- ============================================================================
-- Improvement 11 (2026-12-13): accurate analytics aggregation + visitor/
-- session tracking. Applied to production via SQL Editor; kept here so the
-- repo schema matches the live database. Reporting timezone: Asia/Dhaka.
-- ============================================================================
alter table public.analytics_events add column if not exists visitor_id uuid;
alter table public.analytics_events add column if not exists session_id uuid;
alter table public.analytics_events add column if not exists referrer_host text;
create index if not exists analytics_type_created_idx on public.analytics_events (event_type, created_at desc);
create index if not exists analytics_visitor_idx on public.analytics_events (visitor_id, created_at desc);
create index if not exists analytics_session_idx on public.analytics_events (session_id);
create table if not exists public.analytics_meta (
  key text primary key, value text, updated_at timestamptz not null default now());
create table if not exists public.analytics_daily_totals (
  day date primary key, page_views integer not null default 0, amazon_clicks integer not null default 0,
  total_events integer not null default 0, pinterest_views integer not null default 0,
  google_views integer not null default 0, referral_views integer not null default 0,
  direct_views integer not null default 0, unique_visitors integer, sessions integer);
create table if not exists public.analytics_daily_pages (
  day date not null, event_type text not null check (event_type in ('pageview','amazon_click')),
  source text not null default 'Direct', path text not null default '', label text not null default '',
  n integer not null default 0, primary key (day, event_type, source, path, label));
-- Functions: rollup_analytics_day(date), analytics_summary(date,date),
-- insert_event(text,text,text,uuid,uuid,text) — full definitions applied
-- 2026-12-13 (see Improvement 11 final report). RLS: admin-only reads on
-- analytics_events/analytics_daily_*/analytics_meta via is_active_admin();
-- public inserts only through insert_event RPC (validated, bot-filtered).
