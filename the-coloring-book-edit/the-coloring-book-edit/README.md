# THE COLORING BOOK EDIT

Premium editorial Amazon Associates affiliate website for the USA market.
Tagline: **Discover Beautiful Books. Find Your Next Favorite.**
Primary niche: Adult Coloring Books. Secondary: Cozy, Kids, Mandala, Floral
(plus Animal, Botanical and Seasonal categories).
Primary traffic source: Pinterest. Secondary: Google organic search.

> **Status:** All code work is finished and verified locally. The site and
> admin are fully wired to Supabase; nothing is deployed live and no SQL has
> been run on the owner's project yet. The owner only has to do the short
> one-time sequence below, once, at the end.

## ⭐ One-time end sequence (owner does each step once)

1. **Run the SQL once.** Supabase dashboard → **SQL Editor** → **New query**
   → paste the whole `supabase/schema.sql` file → **Run**. It creates all
   19 tables, Row Level Security policies, the 8 categories, 3 admin roles
   with permissions, 7 Pinterest boards and the default site settings.
   (Safe to re-run if ever needed; it never deletes content.)
2. **Copy two values into Vercel.** Supabase → **Project Settings → API**:
   copy **Project URL** and the **anon public** key. In Vercel → your
   project → **Settings → Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL` = the Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the anon public key
   - `NEXT_PUBLIC_SITE_URL` = your site's URL (after first deploy, update it
     to the real domain and redeploy once)
   
   Never share the **service-role key** or the **database password** in
   chat — this app does not need them. Row Level Security protects the data.
3. **Upload the single zip once.** Unzip `the-coloring-book-edit.zip`,
   upload the folder to a new GitHub repository (one upload), then in
   Vercel **Add New → Project → Import** that repository → **Deploy**.
4. **Create your admin account.** Open `your-site/admin` → **Create
   account** with your email + a strong password. The first account
   automatically becomes **Super Admin**. (If Supabase email confirmation
   is on, confirm from your inbox first, then sign in.) On first sign-in,
   only the 4 real guide articles are imported into Supabase if the
   articles table is empty. There is no placeholder/demo content anywhere:
   books and reviews appear only when real ones are added.
5. **Verify live by clicking:** home, a category, a book page, `/admin`,
   `/sitemap.xml`, `/robots.txt` — before calling anything "live".

Then, when ready: Amazon Associates approval + Special Links (paste them in
Admin → Books / Affiliate Links), Pinterest business account and boards,
Google Analytics + Search Console IDs (Admin → SEO Manager / Settings).

## How the two modes work

- **Supabase mode** (the two env vars above are set): public pages read
  published books/categories/articles/reviews/settings from Supabase;
  admin CRUD in all 16 sections writes to the tables and appears on the
  public site; admin login is Supabase Auth (show/hide password, forgot
  password by reset email, logout); page views, Amazon outbound clicks,
  newsletter signups (consent = pending) and contact messages insert into
  `analytics_events`, `newsletter_subscribers` and `feedback`. The admin
  header shows a green "Supabase mode" banner and any save error.
  If a content table is empty, public pages show an honest empty state
  ("new picks are being added") — never invented books or reviews. Any
  legacy row flagged `is_demo` is filtered out of public pages.
- **Local mode** (env vars absent): categories + the 4 real guide articles
  + `localStorage`, with a first-visit local admin gate, so local
  build/preview always works. The admin shows an amber "Local mode"
  banner. No credentials are hardcoded in either mode.

## Stack

- **Next.js 14 (App Router) + React 18 + TypeScript**
- **Supabase** (PostgreSQL + Auth) via `@supabase/supabase-js`, anon key +
  Row Level Security only. Data layer: `lib/data.ts`; client: `lib/supabase.ts`.
- **Lucide icons** (`lucide-react`) in the admin panel.
- **Styling:** hand-written CSS design system (`app/globals.css` public
  palette, `app/admin/admin.css` dark SaaS admin) instead of Tailwind, so
  the exact brand palettes stay in one auditable place.

Public palette: Warm Ivory `#FAF8F3`, Soft Cream `#F2EDE3`,
Deep Forest Green `#263D32`, Sage `#A6B39B`, Charcoal `#292929`,
Muted Gold `#C3A66A`. Serif headings, sans-serif body.
Admin palette: background `#10131A`, sidebar `#171B24`, cards `#202632`,
accent `#B9A27A`, text `#F5F5F5`, secondary `#A0A6B2`.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: fill the two Supabase values
npm run dev                  # http://localhost:3000
npm run build && npm run start   # production check
```

## What is built

**Public site** — Home (hero from Admin → Appearance, featured categories
incl. Animal, Editor's Picks, collections, latest reviews, educational
guides, consent-based newsletter, footer), category pages (adult, floral,
cozy, mandala, kids, animal, botanical, seasonal), book detail/review pages
(overview, verified-features table, pros/cons, who should buy, verdict,
Amazon CTA with disclosure), Reviews index, Comparisons, Collections,
article pages with Pinterest Save + copyable pin title/description, Search,
About, Contact (saves to admin feedback), Privacy Policy, Affiliate
Disclosure, Terms. Full-screen desktop grid (up to 1680px), mobile single
column, sticky header, mobile hamburger. SEO: per-page metadata, canonical
URLs, Open Graph/Twitter, `sitemap.xml`, `robots.txt`, breadcrumbs, alt
text, internal links, and accurate WebSite JSON-LD only (no fake
Review/AggregateRating schema).

**Admin (`/admin`, English only)** — Premium dark SaaS dashboard,
collapsible sidebar, all 16 sections functional in both modes: Dashboard
(8 summary cards, traffic / affiliate-click charts, top articles,
most-viewed books, traffic sources, recent activity/articles, quick
actions), Books, Categories, Book Reviews, Articles/Blog, Affiliate Links,
Pinterest Manager, SEO Manager, Media Library, Analytics & Reports
(today/7/30/90/custom filters), Newsletter, Comments & Feedback, Website
Appearance (with live preview), User Management (Super Admin / Editor /
Author), Settings, Backup & Maintenance (JSON export/import — restoring
writes back to Supabase in Supabase mode — maintenance toggle, system
health, activity log). CRUD with validation, search/filter, publish/draft,
duplicate, delete with confirmation, copy-link, CSV export. No dead buttons.

**Honesty rules kept everywhere:** authentic content only — no demo or
placeholder entries at all. Books appear only when the owner adds real
ones with verified details and a legitimate Amazon Special Link; until
then shelves show an honest "being curated" empty state. The 4
educational articles are original. Charts show real recorded events only.
**Clicks are never presented as purchases or
earnings** — confirmed sales appear only in Amazon Associates reports.
Disclosure — "As an Amazon Associate I earn from qualifying purchases." —
appears on the homepage, book/review pages, footer and the Affiliate
Disclosure page. No fake reviews/ratings/prices/testimonials, no copied
Amazon reviews, no unauthorized Amazon images, no auto-publishing Pinterest
pins, newsletter subscriptions record consent and stay "pending" until a
properly configured email provider confirms them.

## Database (`supabase/schema.sql`)

19 tables: `users`, `roles`, `permissions`, `books`, `categories`,
`articles`, `book_reviews`, `affiliate_links`, `book_categories`,
`article_categories`, `pinterest_pins`, `pinterest_boards`, `media_files`,
`analytics_events`, `newsletter_subscribers`, `site_settings`,
`activity_logs`, `backups`, `feedback` — with UUIDs, slugs, statuses,
timestamps, relationships, indexes, `updated_at` triggers, an auth trigger
(first account = Super Admin, later accounts = Author), and Row Level
Security: public reads published content + non-secret settings only and may
insert analytics/newsletter/contact rows; all other writes require an
authenticated active admin profile. The file was syntax-checked with the
PostgreSQL grammar and executed twice against a local PostgreSQL instance
(with a stubbed `auth` schema) to prove it runs and is idempotent, seeding
8 categories, 3 roles, 168 permissions, 7 boards and 4 settings rows.

## Configuration the owner provides (never invented)

Supabase Project URL + anon key (above), Amazon Associates ID and Special
Links (after approval), Google Analytics ID, Search Console verification,
Pinterest/social URLs, newsletter/email provider credentials (server-side
only), and real book data with authorized cover images. Empty fields are
clearly labeled in Admin → Settings / SEO Manager.

## Admin usage guide (short)

1. `/admin` → create/sign in to your account (first account = Super Admin).
2. **Books:** add real books with verified details; paste the Amazon Special
   Link; tick Featured for Editor's Picks; Publish.
3. **Articles/Reviews:** write original content, fill SEO + Pinterest
   fields, Save Draft or Publish.
4. **Pinterest Manager:** plan 1000×1500 pins, copy pin content, publish on
   Pinterest yourself, then Mark Published.
5. **Analytics:** watch real page views / outbound clicks; check Amazon
   Associates reports for confirmed sales and earnings.
6. **Users:** add Editor/Author profiles here; each person also creates a
   Supabase Auth account with the same email to sign in.
7. **Backup:** export JSON regularly. **Settings:** add IDs/URLs as
   accounts are approved.

## Honest limitations

- Nothing is deployed and no SQL has been run on the owner's Supabase
  project yet — that is the one-time sequence above, with the owner's
  permission.
- Media Library stores each image with its `media_files` record (keep
  images under 1.5 MB); a Supabase Storage bucket can replace this later
  without changing the admin UI.
- Editor/Author permissions are seeded and profiles are role-based, but
  RLS currently grants write access to any *active* admin profile; tighten
  per-role policies before giving accounts to other people.
- Shelves with no real books yet show an honest empty state; the
  T-Shirts page (`/t-shirts`, header link) likewise stays empty until the
  owner publishes real designs in Admin → T-Shirts (max 30 on one page,
  stored as JSON in `site_settings` key `tshirts` — no schema change).
  No fake products, prices, ratings or copied images.
- Newsletter email cannot be sent until an email provider is configured;
  signups are stored as pending with consent.
- Analytics are first-party events in Supabase; add GA4 in Admin → SEO
  Manager when ready.
