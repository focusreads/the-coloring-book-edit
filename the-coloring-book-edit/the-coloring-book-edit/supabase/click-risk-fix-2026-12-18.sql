-- ============================================================================
-- Click-inflation hardening (security audit M-1, 2026-12-18)
-- Sir approved SQL + deploy for this fix on 2026-12-18.
--
-- What changes: public.insert_event is replaced with a version that
-- repeats the /api/track route's abuse limits inside the database, so
-- they hold no matter which server instance (or direct RPC caller)
-- sends the event:
--   1. Identical amazon_click dedupe: same visitor + label + path
--      within 10 seconds is recorded once.
--   2. Per-visitor caps: max 30 amazon_clicks/minute and max 120
--      events/minute (existing cap kept) per visitor_id.
--   3. Stricter validation: path charset allowlist, label control
--      characters stripped, referrer host must be a plain hostname.
--   4. Bot user-agent filtering kept; source derivation unchanged.
-- Historical rows are NOT deleted or altered. Rollups
-- (analytics_daily_*) are untouched. A dedupe index is added.
-- Rollback: re-run section 7 of hidden_files/imp11-migration.sql
-- (previous insert_event definition) and drop the new index.
-- ============================================================================

create index if not exists analytics_dedupe_idx
  on public.analytics_events (visitor_id, event_type, created_at desc);

create or replace function public.insert_event(
  p_type text, p_label text, p_path text,
  p_visitor uuid, p_session uuid, p_ref_host text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_ua text := '';
  v_host text := lower(left(coalesce(p_ref_host,''), 120));
  v_label text := regexp_replace(left(coalesce(p_label,''), 200), '[\x00-\x1f\x7f]', '', 'g');
  v_path text := left(coalesce(p_path,''), 300);
  v_source text;
begin
  begin
    v_ua := coalesce((current_setting('request.headers', true)::jsonb ->> 'user-agent'), '');
  exception when others then v_ua := '';
  end;
  if p_type not in ('pageview','amazon_click') then return; end if;
  if v_path <> '' and v_path !~ '^/[A-Za-z0-9\-/_%.]{0,299}$' then return; end if;
  if v_host <> '' and v_host !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then
    v_host := '';
  end if;
  if v_ua ~* '(bot|crawl|spider|slurp|bingpreview|facebookexternalhit|headless|python-requests|curl/|wget/)' then return; end if;
  if p_type = 'amazon_click' then
    -- Site-wide click cap: real traffic is far below this; it
    -- bounds inflation even when visitor IDs rotate or are absent.
    if (select count(*) from public.analytics_events
        where event_type = 'amazon_click'
          and created_at > now() - interval '1 minute') >= 120 then
      return;
    end if;
  end if;
  if p_visitor is not null then
    -- Overall per-visitor cap (kept from the previous definition).
    if (select count(*) from public.analytics_events
        where visitor_id = p_visitor and created_at > now() - interval '1 minute') >= 120 then
      return;
    end if;
    if p_type = 'amazon_click' then
      -- Click-specific cap: 30 clicks/minute per visitor.
      if (select count(*) from public.analytics_events
          where visitor_id = p_visitor and event_type = 'amazon_click'
            and created_at > now() - interval '1 minute') >= 30 then
        return;
      end if;
      -- Identical-click dedupe: same visitor + label + path within
      -- 10 seconds counts once (double-fire and scripted repeats).
      if exists (select 1 from public.analytics_events
          where visitor_id = p_visitor and event_type = 'amazon_click'
            and label = v_label and path = v_path
            and created_at > now() - interval '10 seconds') then
        return;
      end if;
    end if;
  end if;
  v_source := case
    when v_host like '%pinterest.%' then 'Pinterest'
    when v_host like '%google.%' then 'Google Organic'
    when v_host <> '' then 'Other Referral'
    else 'Direct' end;
  insert into public.analytics_events
    (event_type, label, path, source, visitor_id, session_id, referrer_host)
  values (p_type, v_label, v_path,
          v_source, p_visitor, p_session, nullif(v_host,''));
end $$;

revoke all on function public.insert_event(text,text,text,uuid,uuid,text) from public;
grant execute on function public.insert_event(text,text,text,uuid,uuid,text) to anon, authenticated;

-- Verification queries (read-only; run after applying):
--   select count(*) from public.analytics_events;                       -- row count unchanged by migration itself
--   select proname from pg_proc where proname = 'insert_event';          -- function present
--   select indexname from pg_indexes where indexname = 'analytics_dedupe_idx';
