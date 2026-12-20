-- ============================================================================
-- DRAFT — DO NOT RUN YET
-- THE COLORING BOOK EDIT — Commercial License (Skrill + Payoneer)
-- Prepared 2026-12-19. Run ONLY with sir's separate SQL permission,
-- in the Supabase SQL Editor, once. Safe to re-run: "if not exists" /
-- "on conflict do nothing" / "create or replace" throughout;
-- re-running never deletes orders, codes, or settings.
--
-- What this creates:
--   license_settings — one row: on/off, price, merchant emails,
--                      terms text, watermark + test-mode switches.
--                      Seeded DISABLED with empty emails; sir turns
--                      it on in Admin when ready.
--   license_secrets  — Skrill secret word(s) + test email. NO table
--                      grants and NO RLS policies: only the
--                      SECURITY DEFINER RPCs below can read it, and
--                      the secret is never returned to any client.
--   license_orders   — one row per payment reference.
--   license_codes    — one row per order: salted SHA-256 hash of the
--                      unlock code (plain code kept only for the
--                      30-day buyer reveal window, then nulled).
--   license_attempts — rate-limit counters (orders, claims, status
--                      checks, code validations, Skrill callbacks).
--   license_* RPCs   — the only public write path (anon key app,
--                      same pattern as insert_event). Skrill
--                      signatures are verified inside
--                      license_skrill_status with the secret from
--                      license_secrets.
--
-- Skrill callback facts (Paysafe Wallet Checkout docs, checked
-- 2026-12-19): the status callback posts pay_to_email,
-- pay_from_email, merchant_id, customer_id, transaction_id (our
-- reference), mb_amount, mb_currency, status, failed_reason_code,
-- md5sig, sha2sig, amount, currency, payment_type. There is NO
-- mb_transaction_id in the current callback, and mb_amount /
-- mb_currency are in the merchant WALLET currency (not always
-- USD) — so the amount check uses the form values amount/currency
-- and mb_* are recorded in the order note. Skrill retries the
-- callback up to 10 times until HTTP 200; duplicates are handled
-- idempotently by the order state machine.
--
-- Run order on sir's go-ahead:
--   1. Run this file in the Supabase SQL Editor (after schema.sql,
--      which provides public.is_active_admin() and
--      public.touch_updated_at()).
--   2. Deploy the site build (sir's separate deploy permission).
--   3. In Admin → Commercial License: set the Skrill secret word
--      (lowercase, max 10 chars, no special characters), merchant
--      emails and price, test with test mode, then enable.
--   4. Verify with the queries at the bottom of this file.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------- Tables ----------
create table if not exists public.license_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  price_usd numeric(10,2) not null default 50 check (price_usd > 0),
  currency text not null default 'USD',
  skrill_email text not null default '',
  payoneer_email text not null default '',
  terms_text text not null default '',
  watermark_enabled boolean not null default true,
  test_mode boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.license_secrets (
  id integer primary key default 1 check (id = 1),
  skrill_secret_word text,
  skrill_test_email text,
  skrill_test_secret_word text,
  updated_at timestamptz not null default now()
);

create table if not exists public.license_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  buyer_email text not null,
  buyer_name text not null default '',
  method text not null check (method in ('skrill','payoneer')),
  amount numeric(10,2) not null check (amount > 0),
  currency text not null default 'USD',
  status text not null default 'pending'
    check (status in ('pending','claim_submitted','paid','approved','rejected','expired','refunded')),
  skrill_txn_id text unique,
  skrill_pay_from_email text,
  payoneer_txn_id text,
  test_mode boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz,
  decided_at timestamptz,
  decided_by uuid
);
create index if not exists license_orders_buyer_email_idx on public.license_orders (lower(buyer_email));
create index if not exists license_orders_created_idx on public.license_orders (created_at desc);
create index if not exists license_orders_status_idx on public.license_orders (status);

create table if not exists public.license_codes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.license_orders(id) on delete restrict,
  license_id text not null unique,
  code_prefix text not null,
  code_salt text not null,
  code_hash text not null,
  code_plain text,
  plain_until timestamptz,
  status text not null default 'active' check (status in ('active','revoked')),
  issued_at timestamptz not null default now(),
  last_validated_at timestamptz,
  validation_count integer not null default 0 check (validation_count >= 0)
);
create index if not exists license_codes_prefix_idx on public.license_codes (code_prefix);
create index if not exists license_codes_status_idx on public.license_codes (status);

create table if not exists public.license_attempts (
  id bigint generated always as identity primary key,
  kind text not null,
  ip_hash text not null default '',
  subject text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists license_attempts_ip_idx on public.license_attempts (kind, ip_hash, created_at desc);
create index if not exists license_attempts_subject_idx on public.license_attempts (kind, subject, created_at desc);

-- ---------- updated_at triggers (reuse public.touch_updated_at) ----------
do $$
declare t text;
begin
  foreach t in array array['license_settings','license_secrets','license_orders']
  loop
    execute format('drop trigger if exists touch_%s on public.%s', t, t);
    execute format('create trigger touch_%s before update on public.%s for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------- Seed: settings (DISABLED, empty emails) + secrets row ----------
insert into public.license_settings (id, enabled, price_usd, currency, skrill_email, payoneer_email, terms_text, watermark_enabled, test_mode)
values (1, false, 50, 'USD', '', '', $terms$Commercial License — The Coloring Book Edit

This license lets you use our coloring page designs in products and projects you sell or use in your business.

You may:
• Print and sell physical products using the designs (for example coloring books, worksheets, activity packs, classroom materials, and merchandise).
• Use the designs in digital products you sell (for example printable packs and e-books), as part of a finished product.
• Color, resize, and combine the designs with your own work.

You may not:
• Sell, share, or give away the design files themselves (the raw coloring pages) as a standalone product or free download.
• Claim the designs as your own artwork or register them as a trademark or logo.
• Use the designs in a way that suggests The Coloring Book Edit endorses your product.

One license covers one buyer (person or business). The license does not expire. Keep your license certificate and code as proof of purchase. If a payment is refunded or charged back, the license ends.

Questions: contact us through the website contact page.$terms$, true, false)
on conflict (id) do nothing;

insert into public.license_secrets (id) values (1)
on conflict (id) do nothing;

-- ---------- Internal helpers (not executable by clients) ----------
create or replace function public.license_rand_string(p_len integer)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_alpha constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_out text := '';
  v_b bytea;
  v_i integer;
  v_byte integer;
begin
  while length(v_out) < p_len loop
    v_b := gen_random_bytes(p_len * 2);
    for v_i in 0 .. octet_length(v_b) - 1 loop
      v_byte := get_byte(v_b, v_i);
      if v_byte < 248 then
        v_out := v_out || substr(v_alpha, (v_byte % 31) + 1, 1);
        exit when length(v_out) >= p_len;
      end if;
    end loop;
  end loop;
  return v_out;
end $$;

create or replace function public.license_normalize_code(p_code text)
returns text
language sql security definer set search_path = public as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

create or replace function public.license_format_code(p_norm text)
returns text
language sql security definer set search_path = public as $$
  select substr(p_norm, 1, 4) || '-' || substr(p_norm, 5, 4) || '-' || substr(p_norm, 9, 4);
$$;

-- hex(sha256(utf8(saltHex || normalizedCode))) — byte-for-byte the
-- same as createHash('sha256').update(saltHex + normalized, 'utf8')
-- in lib/license/core.mjs.
create or replace function public.license_hash_code(p_salt text, p_norm text)
returns text
language sql security definer set search_path = public as $$
  select encode(digest(convert_to(p_salt || p_norm, 'UTF8'), 'sha256'), 'hex');
$$;

create or replace function public.license_log_attempt(p_kind text, p_ip_hash text, p_subject text)
returns void
language sql security definer set search_path = public as $$
  insert into public.license_attempts (kind, ip_hash, subject)
  values (p_kind, coalesce(p_ip_hash, ''), coalesce(p_subject, ''));
$$;

-- Issue (or with p_replace, reissue) an order's code. One code row
-- per order: reissue keeps license_id + issued_at, replaces the
-- code material, resets validation_count and the 30-day reveal
-- window. Internal only — execute is revoked below.
create or replace function public.license_issue_code(p_order_id uuid, p_replace boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_existing public.license_codes%rowtype;
  v_code text;
  v_salt text;
  v_license_id text;
  v_id uuid;
  v_tries integer := 0;
begin
  select * into v_existing from public.license_codes where order_id = p_order_id;
  if found and v_existing.status = 'active' and not p_replace then
    return v_existing.id;
  end if;
  v_code := public.license_rand_string(12);
  v_salt := encode(gen_random_bytes(16), 'hex');
  if found then
    update public.license_codes set
      code_prefix = substr(v_code, 1, 4),
      code_salt = v_salt,
      code_hash = public.license_hash_code(v_salt, v_code),
      code_plain = public.license_format_code(v_code),
      plain_until = now() + interval '30 days',
      status = 'active',
      last_validated_at = null,
      validation_count = 0
    where id = v_existing.id;
    return v_existing.id;
  end if;
  loop
    v_tries := v_tries + 1;
    v_license_id := 'CBE-' || to_char(now() at time zone 'UTC', 'YYYY') || '-' || public.license_rand_string(6);
    begin
      insert into public.license_codes
        (order_id, license_id, code_prefix, code_salt, code_hash, code_plain, plain_until, status, issued_at)
      values
        (p_order_id, v_license_id, substr(v_code, 1, 4), v_salt,
         public.license_hash_code(v_salt, v_code), public.license_format_code(v_code),
         now() + interval '30 days', 'active', now())
      returning id into v_id;
      return v_id;
    exception when unique_violation then
      if v_tries >= 10 then raise; end if;
    end;
  end loop;
end $$;

-- ---------- Public RPCs ----------
create or replace function public.license_public_settings()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_s public.license_settings%rowtype;
  v_test_email text;
begin
  select * into v_s from public.license_settings where id = 1;
  if not found or not v_s.enabled then
    return jsonb_build_object('enabled', false);
  end if;
  select coalesce(skrill_test_email, '') into v_test_email from public.license_secrets where id = 1;
  return jsonb_build_object(
    'enabled', true,
    'priceUsd', v_s.price_usd,
    'currency', v_s.currency,
    'skrillEmail', case when v_s.test_mode then coalesce(v_test_email, '') else v_s.skrill_email end,
    'payoneerEmail', v_s.payoneer_email,
    'termsText', v_s.terms_text,
    'watermarkEnabled', v_s.watermark_enabled,
    'testMode', v_s.test_mode
  );
end $$;

create or replace function public.license_create_order(p_email text, p_name text, p_method text, p_ip_hash text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_s public.license_settings%rowtype;
  v_email text := trim(coalesce(p_email, ''));
  v_name text := coalesce(p_name, '');
  v_effective_skrill text;
  v_test_email text;
  v_email_attempts integer;
  v_email_orders integer;
  v_ip_attempts integer;
  v_reference text;
  v_tries integer := 0;
begin
  if length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_email');
  end if;
  if length(v_name) > 120 then
    return jsonb_build_object('ok', false, 'error', 'invalid_name');
  end if;
  if coalesce(p_method, '') not in ('skrill', 'payoneer') then
    return jsonb_build_object('ok', false, 'error', 'invalid_method');
  end if;
  select * into v_s from public.license_settings where id = 1;
  if not found or not v_s.enabled then
    return jsonb_build_object('ok', false, 'error', 'license_disabled');
  end if;
  select coalesce(skrill_test_email, '') into v_test_email from public.license_secrets where id = 1;
  v_effective_skrill := case when v_s.test_mode then coalesce(v_test_email, '') else v_s.skrill_email end;
  if p_method = 'skrill' and coalesce(trim(v_effective_skrill), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'method_unavailable');
  end if;
  if p_method = 'payoneer' and coalesce(trim(v_s.payoneer_email), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'method_unavailable');
  end if;

  -- Rate caps: log first, then count including this attempt.
  -- ≤5 orders/email/24h (attempts + orders cross-check), ≤20/ip/24h.
  perform public.license_log_attempt('order', p_ip_hash, lower(v_email));
  select count(*) into v_email_attempts from public.license_attempts
    where kind = 'order' and subject = lower(v_email) and created_at > now() - interval '24 hours';
  select count(*) into v_email_orders from public.license_orders
    where lower(buyer_email) = lower(v_email) and created_at > now() - interval '24 hours';
  if v_email_attempts > 5 or v_email_orders >= 5 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  select count(*) into v_ip_attempts from public.license_attempts
    where kind = 'order' and ip_hash = coalesce(p_ip_hash, '') and created_at > now() - interval '24 hours';
  if v_ip_attempts > 20 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;

  loop
    v_tries := v_tries + 1;
    v_reference := 'CBE-LIC-' || to_char(now() at time zone 'UTC', 'YYYYMMDD') || '-' || public.license_rand_string(6);
    begin
      insert into public.license_orders (reference, buyer_email, buyer_name, method, amount, currency, status, test_mode)
      values (v_reference, v_email, trim(v_name), p_method, v_s.price_usd, 'USD', 'pending', v_s.test_mode);
      exit;
    exception when unique_violation then
      if v_tries >= 10 then
        return jsonb_build_object('ok', false, 'error', 'reference_collision');
      end if;
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'reference', v_reference,
    'amount', v_s.price_usd,
    'currency', 'USD',
    'testMode', v_s.test_mode
  );
end $$;

-- Skrill Quick Checkout status callback. Verifies the md5sig with
-- the secret from license_secrets (never returned), checks
-- pay_to_email, pay_from_email presence, and the FORM amount /
-- currency against the order. mb_amount/mb_currency (merchant
-- wallet currency) are recorded in the order note and used verbatim
-- in the signature. Idempotent: a repeat status-2 callback on a
-- paid/approved order returns 'duplicate' without re-issuing.
create or replace function public.license_skrill_status(
  p_pay_to_email text,
  p_pay_from_email text,
  p_merchant_id text,
  p_mb_amount text,
  p_mb_currency text,
  p_status text,
  p_md5sig text,
  p_transaction_id text,
  p_amount text,
  p_currency text,
  p_payment_type text,
  p_failed_reason_code text,
  p_ip_hash text
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order public.license_orders%rowtype;
  v_reference text := upper(trim(coalesce(p_transaction_id, '')));
  v_status text := trim(coalesce(p_status, ''));
  v_expected_email text;
  v_secret text;
  v_expected_sig text;
  v_composite text;
  v_note text;
begin
  perform public.license_log_attempt('skrill_cb', p_ip_hash, v_reference);

  select * into v_order from public.license_orders where reference = v_reference;
  if not found then
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'unknown_reference');
  end if;
  if v_order.method <> 'skrill' then
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'wrong_method');
  end if;

  -- Credentials follow the mode the order was created in.
  if v_order.test_mode then
    select coalesce(skrill_test_email, ''), coalesce(skrill_test_secret_word, '')
      into v_expected_email, v_secret from public.license_secrets where id = 1;
  else
    select skrill_email into v_expected_email from public.license_settings where id = 1;
    select coalesce(skrill_secret_word, '') into v_secret from public.license_secrets where id = 1;
  end if;
  if coalesce(trim(v_expected_email), '') = '' or coalesce(v_secret, '') = '' then
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'skrill_not_configured');
  end if;
  if lower(trim(coalesce(p_pay_to_email, ''))) <> lower(trim(v_expected_email)) then
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'pay_to_mismatch');
  end if;
  if coalesce(trim(p_pay_from_email), '') = '' or trim(p_pay_from_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'missing_pay_from_email');
  end if;

  v_expected_sig := upper(md5(
    coalesce(p_merchant_id, '') ||
    coalesce(p_transaction_id, '') ||
    upper(md5(v_secret)) ||
    coalesce(p_mb_amount, '') ||
    coalesce(p_mb_currency, '') ||
    coalesce(p_status, '')
  ));
  if v_expected_sig <> upper(trim(coalesce(p_md5sig, ''))) then
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'bad_signature');
  end if;
  if upper(trim(coalesce(p_currency, ''))) <> upper(v_order.currency) then
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'currency_mismatch');
  end if;
  -- Guard the cast with a separate regex check (OR does not
  -- guarantee evaluation order, and a bad cast would raise).
  if trim(coalesce(p_amount, '')) !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' then
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'amount_mismatch');
  end if;
  if trim(p_amount)::numeric <> v_order.amount then
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'amount_mismatch');
  end if;

  v_composite := v_reference || ':' || v_status || ':' || coalesce(p_mb_amount, '');
  v_note := 'Skrill mb_amount=' || coalesce(p_mb_amount, '') || ' mb_currency=' || coalesce(p_mb_currency, '')
    || case when coalesce(trim(p_failed_reason_code), '') <> ''
            then ' failed_reason_code=' || trim(p_failed_reason_code) else '' end;

  if v_status = '2' then
    if v_order.status in ('paid', 'approved') then
      return jsonb_build_object('ok', true, 'result', 'duplicate');
    end if;
    if v_order.status not in ('pending', 'claim_submitted') then
      return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'order_closed');
    end if;
    update public.license_orders set
      status = 'paid', paid_at = now(), skrill_txn_id = v_composite,
      skrill_pay_from_email = trim(p_pay_from_email), note = v_note
    where id = v_order.id;
    perform public.license_issue_code(v_order.id, false);
    return jsonb_build_object('ok', true, 'result', 'paid');
  end if;

  if v_status = '0' then
    if v_order.status in ('paid', 'approved') then
      return jsonb_build_object('ok', true, 'result', 'duplicate');
    end if;
    if v_order.status in ('pending', 'claim_submitted') then
      update public.license_orders set
        skrill_pay_from_email = trim(p_pay_from_email), note = v_note
      where id = v_order.id;
      return jsonb_build_object('ok', true, 'result', 'pending');
    end if;
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'order_closed');
  end if;

  if v_status in ('-1', '-2') then
    if v_order.status in ('paid', 'approved') then
      return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'already_paid');
    end if;
    if v_order.status = 'rejected' then
      return jsonb_build_object('ok', true, 'result', 'duplicate');
    end if;
    if v_order.status in ('pending', 'claim_submitted') then
      update public.license_orders set
        status = 'rejected', decided_at = now(), skrill_txn_id = v_composite,
        skrill_pay_from_email = trim(p_pay_from_email), note = v_note
      where id = v_order.id;
      return jsonb_build_object('ok', true, 'result', 'rejected');
    end if;
    return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'order_closed');
  end if;

  if v_status = '-3' then
    if v_order.status = 'refunded' then
      return jsonb_build_object('ok', true, 'result', 'duplicate');
    end if;
    update public.license_orders set
      status = 'refunded', decided_at = now(), skrill_txn_id = v_composite,
      skrill_pay_from_email = trim(p_pay_from_email), note = v_note
    where id = v_order.id;
    update public.license_codes set status = 'revoked'
      where order_id = v_order.id and status = 'active';
    return jsonb_build_object('ok', true, 'result', 'refunded');
  end if;

  return jsonb_build_object('ok', false, 'result', 'ignored', 'error', 'bad_status');
end $$;

create or replace function public.license_submit_claim(p_reference text, p_email text, p_txn_id text, p_ip_hash text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reference text := upper(trim(coalesce(p_reference, '')));
  v_txn text := trim(coalesce(p_txn_id, ''));
  v_count integer;
  v_order public.license_orders%rowtype;
begin
  perform public.license_log_attempt('claim', p_ip_hash, v_reference);
  select count(*) into v_count from public.license_attempts
    where kind = 'claim' and ip_hash = coalesce(p_ip_hash, '') and created_at > now() - interval '1 hour';
  if v_count > 10 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if length(v_txn) < 3 or length(v_txn) > 80 then
    return jsonb_build_object('ok', false, 'error', 'invalid_txn');
  end if;
  select * into v_order from public.license_orders where reference = v_reference;
  if not found or lower(v_order.buyer_email) <> lower(trim(coalesce(p_email, ''))) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_order.method <> 'payoneer' then
    return jsonb_build_object('ok', false, 'error', 'wrong_method');
  end if;
  if v_order.status not in ('pending', 'claim_submitted') then
    return jsonb_build_object('ok', false, 'error', 'order_closed');
  end if;
  update public.license_orders set
    payoneer_txn_id = v_txn, status = 'claim_submitted'
  where id = v_order.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.license_order_status(p_reference text, p_email text, p_ip_hash text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reference text := upper(trim(coalesce(p_reference, '')));
  v_count integer;
  v_order public.license_orders%rowtype;
  v_code public.license_codes%rowtype;
  v_out jsonb;
begin
  perform public.license_log_attempt('status', p_ip_hash, v_reference);
  select count(*) into v_count from public.license_attempts
    where kind = 'status' and ip_hash = coalesce(p_ip_hash, '') and created_at > now() - interval '1 hour';
  if v_count > 30 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  select * into v_order from public.license_orders where reference = v_reference;
  if not found or lower(v_order.buyer_email) <> lower(trim(coalesce(p_email, ''))) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  -- Lazy plain-code expiry: after the 30-day window the plain code
  -- is nulled on read and can never be shown again.
  update public.license_codes set code_plain = null
    where order_id = v_order.id and code_plain is not null and plain_until <= now();
  v_out := jsonb_build_object(
    'ok', true,
    'status', v_order.status,
    'method', v_order.method,
    'amount', v_order.amount,
    'currency', v_order.currency
  );
  select * into v_code from public.license_codes where order_id = v_order.id;
  if found and v_code.status = 'active' then
    v_out := v_out || jsonb_build_object(
      'licenseId', v_code.license_id,
      'issuedAt', to_char(v_code.issued_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    );
    if v_code.code_plain is not null and v_code.plain_until > now() then
      v_out := v_out || jsonb_build_object('code', v_code.code_plain);
    end if;
  end if;
  return v_out;
end $$;

create or replace function public.license_validate_code(p_code text, p_ip_hash text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_norm text := public.license_normalize_code(p_code);
  v_subject text;
  v_ip_count integer;
  v_code_count integer;
  v_code public.license_codes%rowtype;
  v_order public.license_orders%rowtype;
  v_matched boolean := false;
begin
  v_subject := substr(v_norm, 1, 4) || ':' ||
    substr(encode(digest(convert_to(v_norm, 'UTF8'), 'sha256'), 'hex'), 1, 16);
  perform public.license_log_attempt('validate', p_ip_hash, v_subject);
  select count(*) into v_ip_count from public.license_attempts
    where kind = 'validate' and ip_hash = coalesce(p_ip_hash, '') and created_at > now() - interval '1 hour';
  if v_ip_count > 30 then
    return jsonb_build_object('valid', false, 'error', 'rate_limited');
  end if;
  select count(*) into v_code_count from public.license_attempts
    where kind = 'validate' and subject = v_subject and created_at > now() - interval '24 hours';
  if v_code_count > 100 then
    return jsonb_build_object('valid', false, 'error', 'rate_limited');
  end if;
  if length(v_norm) <> 12 or v_norm ~ '[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]' then
    return jsonb_build_object('valid', false, 'error', 'invalid_code');
  end if;
  for v_code in
    select * from public.license_codes where code_prefix = substr(v_norm, 1, 4)
  loop
    if public.license_hash_code(v_code.code_salt, v_norm) = v_code.code_hash then
      v_matched := true;
      exit;
    end if;
  end loop;
  if not v_matched then
    return jsonb_build_object('valid', false, 'error', 'invalid_code');
  end if;
  if v_code.status <> 'active' then
    return jsonb_build_object('valid', false, 'error', 'revoked');
  end if;
  update public.license_codes set
    last_validated_at = now(), validation_count = validation_count + 1
  where id = v_code.id;
  select * into v_order from public.license_orders where id = v_code.order_id;
  return jsonb_build_object(
    'valid', true,
    'licenseId', v_code.license_id,
    'buyerName', coalesce(v_order.buyer_name, ''),
    'buyerEmail', coalesce(v_order.buyer_email, ''),
    'issuedAt', to_char(v_code.issued_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end $$;

-- ---------- Admin RPCs (active admin session required) ----------
create or replace function public.license_admin_decide(p_order_id uuid, p_decision text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order public.license_orders%rowtype;
begin
  if not public.is_active_admin() then
    return jsonb_build_object('ok', false, 'error', 'not_admin');
  end if;
  select * into v_order from public.license_orders where id = p_order_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if p_decision = 'approve' then
    if v_order.status = 'approved' then
      return jsonb_build_object('ok', true);
    end if;
    update public.license_orders set
      status = 'approved', decided_at = now(), decided_by = auth.uid(),
      paid_at = coalesce(paid_at, now())
    where id = p_order_id;
    perform public.license_issue_code(p_order_id, false);
    return jsonb_build_object('ok', true);
  end if;
  if p_decision = 'reject' then
    if v_order.status = 'rejected' then
      return jsonb_build_object('ok', true);
    end if;
    if v_order.status in ('paid', 'approved') then
      return jsonb_build_object('ok', false, 'error', 'already_paid_use_revoke');
    end if;
    if v_order.status = 'refunded' then
      return jsonb_build_object('ok', false, 'error', 'order_closed');
    end if;
    update public.license_orders set
      status = 'rejected', decided_at = now(), decided_by = auth.uid()
    where id = p_order_id;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'invalid_decision');
end $$;

create or replace function public.license_admin_reissue(p_order_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order public.license_orders%rowtype;
begin
  if not public.is_active_admin() then
    return jsonb_build_object('ok', false, 'error', 'not_admin');
  end if;
  select * into v_order from public.license_orders where id = p_order_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_order.status not in ('paid', 'approved') then
    return jsonb_build_object('ok', false, 'error', 'order_not_paid');
  end if;
  if not exists (select 1 from public.license_codes where order_id = p_order_id) then
    return jsonb_build_object('ok', false, 'error', 'no_code');
  end if;
  perform public.license_issue_code(p_order_id, true);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.license_admin_revoke(p_code_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_active_admin() then
    return jsonb_build_object('ok', false, 'error', 'not_admin');
  end if;
  if not exists (select 1 from public.license_codes where id = p_code_id) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  update public.license_codes set status = 'revoked' where id = p_code_id;
  return jsonb_build_object('ok', true);
end $$;

-- Write-only secret management. Secret words follow the Paysafe
-- rule: lowercase letters/numbers only, max 10 characters, no
-- special characters. An empty value clears the field.
create or replace function public.license_admin_set_secret(p_field text, p_value text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_value text := coalesce(p_value, '');
begin
  if not public.is_active_admin() then
    return jsonb_build_object('ok', false, 'error', 'not_admin');
  end if;
  if p_field in ('skrill_secret_word', 'skrill_test_secret_word') then
    if v_value <> '' and v_value !~ '^[a-z0-9]{1,10}$' then
      return jsonb_build_object('ok', false, 'error',
        'secret_word_invalid: use lowercase letters and numbers only, max 10 characters, no special characters');
    end if;
    if p_field = 'skrill_secret_word' then
      update public.license_secrets set skrill_secret_word = nullif(v_value, '') where id = 1;
    else
      update public.license_secrets set skrill_test_secret_word = nullif(v_value, '') where id = 1;
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if p_field = 'skrill_test_email' then
    v_value := trim(v_value);
    if v_value <> '' and (length(v_value) > 200 or v_value !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
      return jsonb_build_object('ok', false, 'error', 'invalid_email');
    end if;
    update public.license_secrets set skrill_test_email = nullif(v_value, '') where id = 1;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'invalid_field');
end $$;

create or replace function public.license_admin_secret_status()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_s public.license_secrets%rowtype;
begin
  if not public.is_active_admin() then
    return jsonb_build_object('ok', false, 'error', 'not_admin',
      'skrillSecretSet', false, 'testEmailSet', false, 'testSecretSet', false);
  end if;
  select * into v_s from public.license_secrets where id = 1;
  return jsonb_build_object(
    'ok', true,
    'skrillSecretSet', coalesce(v_s.skrill_secret_word, '') <> '',
    'testEmailSet', coalesce(v_s.skrill_test_email, '') <> '',
    'testSecretSet', coalesce(v_s.skrill_test_secret_word, '') <> ''
  );
end $$;

-- ---------- Row Level Security + grants ----------
alter table public.license_settings enable row level security;
alter table public.license_secrets enable row level security;
alter table public.license_orders enable row level security;
alter table public.license_codes enable row level security;
alter table public.license_attempts enable row level security;

-- Tables: no anon access at all. Authenticated admins may read
-- orders/codes/attempts and read+update settings (policies below
-- restrict both to active admins). Secrets: no grants, no policies.
revoke all on public.license_settings, public.license_secrets,
  public.license_orders, public.license_codes, public.license_attempts from anon;
revoke all on public.license_secrets from authenticated;
revoke insert, update, delete on public.license_orders, public.license_codes,
  public.license_attempts from authenticated;
revoke insert, delete on public.license_settings from authenticated;
grant select, update on public.license_settings to authenticated;
grant select on public.license_orders, public.license_codes, public.license_attempts to authenticated;

drop policy if exists "admin select license settings" on public.license_settings;
create policy "admin select license settings" on public.license_settings
  for select to authenticated using (public.is_active_admin());
drop policy if exists "admin update license settings" on public.license_settings;
create policy "admin update license settings" on public.license_settings
  for update to authenticated using (public.is_active_admin()) with check (public.is_active_admin());

drop policy if exists "admin select license orders" on public.license_orders;
create policy "admin select license orders" on public.license_orders
  for select to authenticated using (public.is_active_admin());
drop policy if exists "admin select license codes" on public.license_codes;
create policy "admin select license codes" on public.license_codes
  for select to authenticated using (public.is_active_admin());
drop policy if exists "admin select license attempts" on public.license_attempts;
create policy "admin select license attempts" on public.license_attempts
  for select to authenticated using (public.is_active_admin());
-- license_secrets intentionally has NO policies: RPC-only access.

-- Functions: internal helpers are not executable by clients; the
-- issue function is called only by other SECURITY DEFINER RPCs.
revoke execute on function public.license_rand_string(integer) from public, anon, authenticated;
revoke execute on function public.license_normalize_code(text) from public, anon, authenticated;
revoke execute on function public.license_format_code(text) from public, anon, authenticated;
revoke execute on function public.license_hash_code(text, text) from public, anon, authenticated;
revoke execute on function public.license_log_attempt(text, text, text) from public, anon, authenticated;
revoke execute on function public.license_issue_code(uuid, boolean) from public, anon, authenticated;

revoke execute on function public.license_public_settings() from public;
revoke execute on function public.license_create_order(text, text, text, text) from public;
revoke execute on function public.license_skrill_status(text, text, text, text, text, text, text, text, text, text, text, text, text) from public;
revoke execute on function public.license_submit_claim(text, text, text, text) from public;
revoke execute on function public.license_order_status(text, text, text) from public;
revoke execute on function public.license_validate_code(text, text) from public;
grant execute on function public.license_public_settings() to anon, authenticated;
grant execute on function public.license_create_order(text, text, text, text) to anon, authenticated;
grant execute on function public.license_skrill_status(text, text, text, text, text, text, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.license_submit_claim(text, text, text, text) to anon, authenticated;
grant execute on function public.license_order_status(text, text, text) to anon, authenticated;
grant execute on function public.license_validate_code(text, text) to anon, authenticated;

revoke execute on function public.license_admin_decide(uuid, text) from public, anon;
revoke execute on function public.license_admin_reissue(uuid) from public, anon;
revoke execute on function public.license_admin_revoke(uuid) from public, anon;
revoke execute on function public.license_admin_set_secret(text, text) from public, anon;
revoke execute on function public.license_admin_secret_status() from public, anon;
grant execute on function public.license_admin_decide(uuid, text) to authenticated;
grant execute on function public.license_admin_reissue(uuid) to authenticated;
grant execute on function public.license_admin_revoke(uuid) to authenticated;
grant execute on function public.license_admin_set_secret(text, text) to authenticated;
grant execute on function public.license_admin_secret_status() to authenticated;

-- ---------- Verification (run after the above) ----------
-- select enabled, price_usd, skrill_email, payoneer_email, test_mode from public.license_settings;
-- select public.license_public_settings();  -- expect {"enabled": false} until sir enables it
-- select count(*) from public.license_orders;
-- select count(*) from public.license_codes;
-- As anon (SQL Editor role switcher): selecting license_secrets or
-- license_orders must fail; calling license_issue_code must fail.
