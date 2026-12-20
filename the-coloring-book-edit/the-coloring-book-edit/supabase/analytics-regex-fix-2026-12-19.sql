-- ============================================================================
-- Analytics recording fix (2026-12-19)
--
-- Root cause: the 2026-12-18 hardening (click-risk-fix-2026-12-18.sql)
-- validated the event path with the regex
--   '^/[A-Za-z0-9\-/_%.]{0,299}$'
-- PostgreSQL's ARE regex engine caps repetition counts at 255, so
-- {0,299} is invalid: evaluating the pattern throws SQLSTATE 2201B
-- "invalid regular expression: invalid repetition count(s)".
-- Every real event (non-empty path) hit that line, insert_event
-- raised, PostgREST returned 400, and /api/track swallowed the error
-- behind its always-204 response — recording stopped silently after
-- the last event at 2026-12-18 01:02:19 Asia/Dhaka.
-- Verified 2026-12-19 23:38 +06: direct RPC pageview call returned
-- HTTP 400 {"code":"2201B", ...}; a p_type='__probe__' call returned
-- 204 because it returns at the type check before the path regex.
--
-- Fix: charset-only path check with '*' (v_path is already truncated
-- to 300 chars by left() in DECLARE, so the length bound still
-- holds). Everything else is identical to the 2026-12-18 version.
-- Companion code fix: app/api/track/route.ts now captures the RPC
-- error, logs it, and returns 500 on failure (success stays 204),
-- so a future break is visible in Vercel logs instead of silent.
--
-- Historical rows are NOT deleted or altered. The 2026-12-18/19
-- recording gap is unrecoverable (events were never stored).
-- Rollback: re-run section 7 of hidden_files/imp11-migration.sql
-- (previous insert_event definition, no path regex).
-- Requires sir's SQL permission before running in production.
-- ============================================================================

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
  -- FIX 2026-12-19: was '{0,299}' (invalid in PostgreSQL ARE, max
  -- repetition 255; threw 2201B on every event). Charset check with
  -- '*'; length is already bounded by left(...,300) above.
  if v_path <> '' and v_path !~ '^/[A-Za-z0-9\-/_%.]*$' then return; end if;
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

-- Verification (run after applying; the select is read-only, the
-- function call inserts ONE identifiable test row — delete it after
-- confirming, or keep it labeled as a test):
--   select 'x' ~ '^/[A-Za-z0-9\-/_%.]*$';            -- regex compiles, returns f
--   select public.insert_event('pageview','SQL fix test 2026-12-19','/sql-fix-test',
--     '00000000-0000-4000-a000-000000000001'::uuid, null, '');
--   select event_type, label, path, created_at from public.analytics_events
--     where label = 'SQL fix test 2026-12-19';        -- expect 1 row
--   delete from public.analytics_events where label = 'SQL fix test 2026-12-19';
