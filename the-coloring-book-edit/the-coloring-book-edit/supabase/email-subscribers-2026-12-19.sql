-- ============================================================================
-- Email collection system (sir's order, 2026-12-19)
--
-- What this adds:
--   1. public.email_subscribers — one row per subscriber email.
--   2. public.subscribe_email(p_email, p_source) — the ONLY public
--      write path (security definer, same pattern as insert_event):
--      validates the email format, normalizes to lowercase, dedupes
--      (an existing address is a quiet no-op success), and rate-limits
--      signups per minute so the table cannot be flooded.
--   3. Row Level Security: anon/authenticated get NO direct table
--      access at all (no select/insert/update/delete policies for
--      them). The signed-in admin reads the list through the
--      existing "admin all" policy pattern (is_active_admin()).
--
-- The website calls subscribe_email from POST /api/subscribe
-- (same-origin route with its own origin/rate checks), so limits
-- hold at both layers. Subscriber emails are personal data: they
-- are never exposed to anon readers, and the public site never
-- shows a subscriber count.
--
-- Note: schema.sql also defines a legacy newsletter_subscribers
-- table (consent_status pending/confirmed/unsubscribed) that no
-- code uses. This migration does not touch it; email_subscribers
-- is the live table for the subscribe forms. The legacy table can
-- be dropped in a later cleanup once sir confirms.
--
-- Rollback: drop function public.subscribe_email(text, text);
-- drop table public.email_subscribers;
-- Requires sir's SQL permission before running in production.
-- ============================================================================

create table if not exists public.email_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  source text not null default '',
  status text not null default 'subscribed'
    check (status in ('subscribed', 'unsubscribed')),
  created_at timestamptz not null default now()
);

create index if not exists email_subscribers_created_idx
  on public.email_subscribers (created_at desc);

alter table public.email_subscribers enable row level security;

-- No anon/authenticated policies: direct table access is closed.
-- Admin read/manage goes through the standard admin policy used by
-- every other table (schema.sql section "Admin full access").
drop policy if exists "admin all email_subscribers" on public.email_subscribers;
create policy "admin all email_subscribers" on public.email_subscribers
  for all to authenticated
  using (public.is_active_admin()) with check (public.is_active_admin());

revoke all on public.email_subscribers from anon;
grant select, insert, update, delete on public.email_subscribers to authenticated;

create or replace function public.subscribe_email(p_email text, p_source text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(left(coalesce(p_email, ''), 254)));
  v_source text := regexp_replace(left(coalesce(p_source, ''), 60), '[\x00-\x1f\x7f]', '', 'g');
  v_ua text := '';
begin
  begin
    v_ua := coalesce((current_setting('request.headers', true)::jsonb ->> 'user-agent'), '');
  exception when others then v_ua := '';
  end;
  -- Bot user agents never subscribe (same filter as insert_event).
  if v_ua ~* '(bot|crawl|spider|slurp|bingpreview|facebookexternalhit|headless|python-requests|curl/|wget/)' then
    return false;
  end if;
  -- Format check: one @, dotted domain, no spaces or control chars.
  -- (Length already bounded by left(...,254) above; keep the regex
  -- free of {m,n} bounds above 255 — PostgreSQL ARE caps them.)
  if v_email !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then
    return false;
  end if;
  -- Source allowlist shape: short slug-like label from our own forms
  -- (e.g. 'printable-hub', 'article', 'footer'); anything else is
  -- stored as 'site' so junk never lands in the column.
  if v_source !~ '^[a-z0-9-]*$' then v_source := 'site'; end if;
  if v_source = '' then v_source := 'site'; end if;
  -- Flood guard: at most 30 new subscriptions per minute site-wide
  -- (real signups are far below this; the API route also rate-limits
  -- per IP before the RPC is reached).
  if (select count(*) from public.email_subscribers
      where created_at > now() - interval '1 minute') >= 30 then
    return false;
  end if;
  -- Dedupe: subscribing twice is a quiet success, never an error,
  -- and never reveals whether the address was already listed.
  insert into public.email_subscribers (email, source)
  values (v_email, v_source)
  on conflict (email) do nothing;
  return true;
end $$;

revoke all on function public.subscribe_email(text, text) from public;
grant execute on function public.subscribe_email(text, text) to anon, authenticated;

-- Verification (run after applying; the test insert creates ONE
-- identifiable row — delete it after confirming):
--   select public.subscribe_email('sql-test-2026-12-19@example.com', 'sql-test');
--     -- expect true
--   select public.subscribe_email('not-an-email', 'sql-test');
--     -- expect false
--   select public.subscribe_email('SQL-TEST-2026-12-19@example.com', 'sql-test');
--     -- expect true (dedupe: still one row, lowercased)
--   select email, source, status, created_at from public.email_subscribers
--     where email = 'sql-test-2026-12-19@example.com';
--     -- expect exactly 1 row
--   delete from public.email_subscribers
--     where email = 'sql-test-2026-12-19@example.com';
--   -- As anon (SQL editor role switch or REST): select on
--   -- email_subscribers must return a permission error (42501).
