-- ============================================================================
-- DRAFT — DO NOT RUN YET
-- THE COLORING BOOK EDIT — Kids coloring game ("Play & Color") Admin panel
-- Prepared 2026-12-18. Run ONLY with sir's separate SQL permission
-- (planned sitting: 2026-12-19), in the Supabase SQL Editor, once.
-- Safe to re-run: "if not exists" / "on conflict do nothing" throughout;
-- re-running never deletes content.
--
-- What this creates:
--   game_categories    — game picture categories (Admin-controlled)
--   game_pages         — coloring pictures; svg_url points at the SVG
--                        file in Supabase Storage (bucket site-media,
--                        prefix game/). The database stores ONLY the
--                        URL/reference + metadata — never the artwork
--                        (sir's architecture rule, 2026-12-14).
--   game_parent_links  — parent-gated shelf links (books / site pages
--                        / Amazon SiteStripe links with tag=)
--   site_settings 'gameSettings' row — page titles, SEO, on/off switch
--   RLS: public reads published rows only; writes need an active admin
--        (public.is_active_admin(), same as every other table).
--   Storage policies: active admins may write site-media/game/*.
--
-- Order of operations on sir's go-ahead:
--   1. Run this file in the SQL Editor.
--   2. Run scripts/seed-game-storage.mjs (uploads the 45 starter SVG
--      files from supabase/game-seed/ to Storage). Until the files are
--      uploaded, the game serves its bundled starter artwork, so the
--      page is never broken in between.
--   3. Deploy the site build (sir's separate deploy permission).
--   4. Verify: /play shows 45 pictures; Admin → Coloring Game edits
--      save and appear on the public game.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------- Tables ----------
create table if not exists public.game_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  status text not null default 'published' check (status in ('draft','published','hidden')),
  sort_order integer not null default 0,
  seo_title text,
  seo_description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  category_slug text not null references public.game_categories(slug) on delete restrict,
  age_band text not null default '6-8' check (age_band in ('3-5','6-8','9-12')),
  svg_url text,               -- Supabase Storage URL only (site-media/game/<slug>.svg)
  thumb_url text,             -- optional Storage thumbnail URL
  region_count integer not null default 0 check (region_count >= 0),
  color_by_number boolean not null default false,
  unlock_stickers integer not null default 0 check (unlock_stickers >= 0),
  status text not null default 'draft' check (status in ('draft','published','hidden')),
  sort_order integer not null default 0,
  seo_title text,
  meta_description text,
  focus_keyword text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists game_pages_status_idx on public.game_pages(status);
create index if not exists game_pages_category_idx on public.game_pages(category_slug);
create index if not exists game_pages_sort_idx on public.game_pages(sort_order);

create table if not exists public.game_parent_links (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  href text not null,
  kind text not null default 'internal' check (kind in ('book','internal','amazon')),
  book_slug text,
  status text not null default 'draft' check (status in ('draft','published','hidden')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists game_parent_links_status_idx on public.game_parent_links(status);
create unique index if not exists game_parent_links_href_idx on public.game_parent_links(href);

-- ---------- updated_at triggers (reuse public.touch_updated_at) ----------
do $$
declare t text;
begin
  foreach t in array array['game_categories','game_pages','game_parent_links']
  loop
    execute format('drop trigger if exists touch_%s on public.%s', t, t);
    execute format('create trigger touch_%s before update on public.%s for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------- Permissions (roles table pattern from schema.sql) ----------
insert into public.permissions (role_id, resource, action)
select r.id, res.resource, act.action
from public.roles r
cross join (values ('game_categories'),('game_pages'),('game_parent_links')) as res(resource)
cross join (values ('create'),('read'),('update'),('delete'),('publish'),('manage')) as act(action)
where r.name = 'Super Admin'
on conflict (role_id, resource, action) do nothing;

insert into public.permissions (role_id, resource, action)
select r.id, res.resource, act.action
from public.roles r
cross join (values ('game_categories'),('game_pages'),('game_parent_links')) as res(resource)
cross join (values ('create'),('read'),('update'),('delete'),('publish')) as act(action)
where r.name = 'Editor'
on conflict (role_id, resource, action) do nothing;

-- ---------- Row Level Security ----------
alter table public.game_categories enable row level security;
alter table public.game_pages enable row level security;
alter table public.game_parent_links enable row level security;

grant select on public.game_categories, public.game_pages, public.game_parent_links to anon, authenticated;
grant select, insert, update, delete on public.game_categories, public.game_pages, public.game_parent_links to authenticated;

drop policy if exists "public read published game categories" on public.game_categories;
create policy "public read published game categories" on public.game_categories
  for select using (status = 'published');
drop policy if exists "public read published game pages" on public.game_pages;
create policy "public read published game pages" on public.game_pages
  for select using (status = 'published');
drop policy if exists "public read published game parent links" on public.game_parent_links;
create policy "public read published game parent links" on public.game_parent_links
  for select using (status = 'published');

do $$
declare t text;
begin
  foreach t in array array['game_categories','game_pages','game_parent_links']
  loop
    execute format('drop policy if exists "admin all %s" on public.%s', t, t);
    execute format('create policy "admin all %s" on public.%s for all to authenticated using (public.is_active_admin()) with check (public.is_active_admin())', t, t);
  end loop;
end $$;

-- ---------- Storage: game SVG files (bucket site-media, prefix game/) ----------
-- The bucket is public-read (existing site-media setup), so kids'
-- browsers can load the SVG files. Writes are admin-only.
drop policy if exists "admin write game storage" on storage.objects;
create policy "admin write game storage" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-media' and name like 'game/%' and public.is_active_admin());
drop policy if exists "admin update game storage" on storage.objects;
create policy "admin update game storage" on storage.objects
  for update to authenticated
  using (bucket_id = 'site-media' and name like 'game/%' and public.is_active_admin())
  with check (bucket_id = 'site-media' and name like 'game/%' and public.is_active_admin());
drop policy if exists "admin delete game storage" on storage.objects;
create policy "admin delete game storage" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-media' and name like 'game/%' and public.is_active_admin());

-- ---------- Seed: settings ----------
insert into public.site_settings (key, value, is_secret) values
  ('gameSettings', $json${
    "enabled": true,
    "pageTitle": "Play & Color",
    "pageHeading": "Play & Color",
    "pageIntro": "Tap a picture, tap a color, tap the picture to fill it. {count} original coloring pages — capybaras, animals, flowers, Christmas, letters and numbers. No downloads, no sign-up, just coloring.",
    "seoTitle": "Coloring Game for Kids — Free Online Coloring Pages",
    "seoDescription": "Play our free kids coloring game: tap to color capybaras, animals, flowers, Christmas pictures, letters and numbers. 45 original coloring pages, no downloads, no sign-up.",
    "seoKeywords": "coloring game, kids coloring, coloring pages, capybara coloring, coloring game kids, free coloring, animal coloring, christmas coloring",
    "parentsHeading": "For parents",
    "parentsIntro": "Keep the coloring going offline with real books and supplies."
  }$json$::jsonb, false)
on conflict (key) do nothing;

-- ---------- Seed: categories ----------
insert into public.game_categories (name, slug, status, sort_order) values
  ('Capybara','capybara','published',1),
  ('Animals','animals','published',2),
  ('Flowers','flowers','published',3),
  ('Christmas','christmas','published',4),
  ('Letters & Numbers','letters-and-numbers','published',5)
on conflict (slug) do nothing;

-- ---------- Seed: 45 starter pictures ----------
-- svg_url = Storage location; files uploaded by scripts/seed-game-storage.mjs.
-- Until upload, the site serves bundled starter artwork (never broken).
insert into public.game_pages (slug, title, category_slug, age_band, svg_url, region_count, color_by_number, status, sort_order) values
  ('capybara-pond','Capybara by the Pond','capybara','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/capybara-pond.svg',34,false,'published',1),
  ('capybara-orange-tree','Capybara Orange Tree','capybara','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/capybara-orange-tree.svg',43,false,'published',2),
  ('capybara-swim','Capybara Swim Day','capybara','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/capybara-swim.svg',26,true,'published',3),
  ('capybara-picnic','Capybara Picnic','capybara','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/capybara-picnic.svg',45,false,'published',4),
  ('capybara-birthday','Capybara Birthday','capybara','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/capybara-birthday.svg',42,false,'published',5),
  ('capybara-sleep','Capybara Sleepy Night','capybara','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/capybara-sleep.svg',23,true,'published',6),
  ('capybara-garden','Capybara Garden Helper','capybara','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/capybara-garden.svg',58,false,'published',7),
  ('capybara-rain','Capybara Rainy Day','capybara','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/capybara-rain.svg',25,true,'published',8),
  ('capybara-face','Capybara Face','capybara','3-5','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/capybara-face.svg',12,false,'published',9),
  ('cat-yarn','Cat and Yarn','animals','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/cat-yarn.svg',31,true,'published',10),
  ('dog-house','Happy Dog','animals','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/dog-house.svg',25,true,'published',11),
  ('owl-night','Owl at Night','animals','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/owl-night.svg',31,true,'published',12),
  ('fish-sea','Fish in the Sea','animals','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/fish-sea.svg',22,true,'published',13),
  ('turtle-beach','Turtle on the Beach','animals','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/turtle-beach.svg',19,true,'published',14),
  ('elephant-tree','Elephant and Tree','animals','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/elephant-tree.svg',28,true,'published',15),
  ('lion-sun','Lion Face','animals','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/lion-sun.svg',39,false,'published',16),
  ('rabbit-carrot','Rabbit and Carrot','animals','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/rabbit-carrot.svg',38,false,'published',17),
  ('penguin-snow','Penguin in the Snow','animals','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/penguin-snow.svg',20,true,'published',18),
  ('butterfly-garden','Big Butterfly','animals','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/butterfly-garden.svg',36,false,'published',19),
  ('happy-fish','Happy Fish','animals','3-5','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/happy-fish.svg',12,false,'published',20),
  ('sunflower-bee','Sunflower and Bee','flowers','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/sunflower-bee.svg',37,false,'published',21),
  ('tulip-garden','Tulip Garden','flowers','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/tulip-garden.svg',25,true,'published',22),
  ('rose-bouquet','Rose Bouquet','flowers','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/rose-bouquet.svg',23,true,'published',23),
  ('daisy-garden','Daisy Garden','flowers','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/daisy-garden.svg',41,false,'published',24),
  ('watering-flowers','Watering the Flowers','flowers','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/watering-flowers.svg',43,false,'published',25),
  ('flower-pot','Flower in a Pot','flowers','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/flower-pot.svg',33,false,'published',26),
  ('rainbow-garden','Rainbow Garden','flowers','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/rainbow-garden.svg',40,false,'published',27),
  ('bee-hive','Bee and Hive','flowers','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/bee-hive.svg',42,false,'published',28),
  ('sunny-flower','Sunny Flower','flowers','3-5','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/sunny-flower.svg',12,false,'published',29),
  ('christmas-tree','Christmas Tree','christmas','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/christmas-tree.svg',32,true,'published',30),
  ('snowman-winter','Snowman','christmas','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/snowman-winter.svg',32,true,'published',31),
  ('reindeer-face','Reindeer','christmas','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/reindeer-face.svg',24,true,'published',32),
  ('christmas-stocking','Christmas Stocking','christmas','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/christmas-stocking.svg',24,true,'published',33),
  ('christmas-wreath','Christmas Wreath','christmas','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/christmas-wreath.svg',35,false,'published',34),
  ('santa-hat-gifts','Santa Hat and Gifts','christmas','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/santa-hat-gifts.svg',26,true,'published',35),
  ('christmas-ball','Christmas Ball','christmas','3-5','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/christmas-ball.svg',12,false,'published',36),
  ('letter-a-apple','Letter A — Apple','letters-and-numbers','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/letter-a-apple.svg',21,true,'published',37),
  ('letter-b-butterfly','Letter B — Butterfly','letters-and-numbers','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/letter-b-butterfly.svg',22,true,'published',38),
  ('letter-c-cat','Letter C — Cat','letters-and-numbers','3-5','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/letter-c-cat.svg',17,false,'published',39),
  ('letter-d-dog','Letter D — Dog','letters-and-numbers','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/letter-d-dog.svg',25,true,'published',40),
  ('number-1-sun','Number 1 — One Sun','letters-and-numbers','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/number-1-sun.svg',19,true,'published',41),
  ('number-2-balloons','Number 2 — Two Balloons','letters-and-numbers','3-5','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/number-2-balloons.svg',15,false,'published',42),
  ('number-3-stars','Number 3 — Three Stars','letters-and-numbers','6-8','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/number-3-stars.svg',25,true,'published',43),
  ('number-5-flowers','Number 5 — Five Flowers','letters-and-numbers','9-12','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/number-5-flowers.svg',40,false,'published',44),
  ('big-star','Big Star','letters-and-numbers','3-5','https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game/big-star.svg',12,false,'published',45)
on conflict (slug) do nothing;

-- ---------- Seed: parent-shelf links ----------
-- Book links verified against the live sitemap 2026-12-18. Amazon
-- links are tagged search links; replace with SiteStripe Special
-- Links in Admin when sir supplies them.
insert into public.game_parent_links (label, href, kind, book_slug, status, sort_order) values
  ('Capy Days — Capybara Coloring Book','/books/capybara-coloring-book-capy-days-51-unique-images-and-animal-fun-facts','book','capybara-coloring-book-capy-days-51-unique-images-and-animal-fun-facts','published',1),
  ('Capybara in a Tiara Coloring Book','/books/capybara-in-a-tiara-coloring-book-for-kids-and-adults-50-cute-adventures-and-fun-capybara-facts','book','capybara-in-a-tiara-coloring-book-for-kids-and-adults-50-cute-adventures-and-fun-capybara-facts','published',2),
  ('47 Cute & Cozy Capybara Coloring Book','/books/capybara-coloring-book-47-cute-cozy-bold-easy-coloring-pages','book','capybara-coloring-book-47-cute-cozy-bold-easy-coloring-pages','published',3),
  ('Marshmallow Hearts Coloring Book','/books/marshmallow-hearts-valentine-s-coloring-book-with-capybaras-kittens-and-squishy-friends','book','marshmallow-hearts-valentine-s-coloring-book-with-capybaras-kittens-and-squishy-friends','published',4),
  ('Capybara Vibes Activity Book','/books/capybara-vibes-activity-book-color-learn-laugh','book','capybara-vibes-activity-book-color-learn-laugh','published',5),
  ('Kids coloring books','/category/kids-coloring-books','internal',null,'published',6),
  ('All coloring book collections','/collections','internal',null,'published',7),
  ('Capybara Collection','/capybara','internal',null,'published',8),
  ('Colored pencils for kids on Amazon','https://www.amazon.com/s?k=colored+pencils+for+kids&tag=thecoloring00-20','amazon',null,'published',9),
  ('Washable markers for kids on Amazon','https://www.amazon.com/s?k=washable+markers+for+kids&tag=thecoloring00-20','amazon',null,'published',10),
  ('Kids coloring books on Amazon','https://www.amazon.com/s?k=kids+coloring+books&tag=thecoloring00-20','amazon',null,'published',11)
on conflict (href) do nothing;

-- ---------- Verification (run after the above; expect 5 / 45 / 11) ----------
-- select count(*) from public.game_categories;
-- select count(*) from public.game_pages where status = 'published';
-- select count(*) from public.game_parent_links where status = 'published';
-- select key from public.site_settings where key = 'gameSettings';
