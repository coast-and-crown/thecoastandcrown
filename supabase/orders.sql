-- The Coast & Crown: orders, sales tax and checkout rules
-- Run after setup.sql. Safe to run more than once.
-- Everything about money is decided here, never in the customer's browser.

-- 1. Let the website reach the tables (row rules still decide who sees what)
revoke all on public.products, public.shop_admins from anon, authenticated;
grant select on public.products to anon;
grant select, insert, update, delete on public.products to authenticated;
grant select on public.shop_admins to authenticated;

-- 2. Shop settings (one row)
create table if not exists public.shop_settings (
  id                 boolean primary key default true check (id),
  -- sandbox: only the signed-in shop admin can check out, with pretend money
  -- live: open to everyone, real money.   closed: nobody can check out
  mode               text not null default 'sandbox' check (mode in ('sandbox', 'live', 'closed')),
  shipping_flat      numeric(10,2) not null default 7.95 check (shipping_flat >= 0),
  free_shipping_over numeric(10,2) check (free_shipping_over >= 0)   -- empty: customers always pay shipping
);
alter table public.shop_settings alter column free_shipping_over drop not null, alter column free_shipping_over drop default;
insert into public.shop_settings (id) values (true) on conflict do nothing;
alter table public.shop_settings enable row level security;
revoke all on public.shop_settings from anon, authenticated;
grant select on public.shop_settings to anon, authenticated;
drop policy if exists "Everyone reads shop settings" on public.shop_settings;
create policy "Everyone reads shop settings" on public.shop_settings for select to anon, authenticated using (true);

-- 3. North Carolina sales tax, state + county + transit.
-- Source: NCDOR "Current Sales and Use Tax Rates", effective July 1, 2026.
-- Check ncdor.gov for changes, which usually start January, April, July or October 1.
create table if not exists public.nc_tax_rates (
  county text primary key,
  rate   numeric(6,5) not null check (rate between 0 and 0.2)
);
alter table public.nc_tax_rates enable row level security;
revoke all on public.nc_tax_rates from anon, authenticated;
grant select on public.nc_tax_rates to anon, authenticated;
drop policy if exists "Everyone reads tax rates" on public.nc_tax_rates;
create policy "Everyone reads tax rates" on public.nc_tax_rates for select to anon, authenticated using (true);
insert into public.nc_tax_rates (county, rate) values
  ('Alamance', 0.0675), ('Alexander', 0.0700), ('Alleghany', 0.0700), ('Anson', 0.0700), ('Ashe', 0.0700),
  ('Avery', 0.0675), ('Beaufort', 0.0675), ('Bertie', 0.0700), ('Bladen', 0.0675), ('Brunswick', 0.0675),
  ('Buncombe', 0.0700), ('Burke', 0.0675), ('Cabarrus', 0.0700), ('Caldwell', 0.0675), ('Camden', 0.0675),
  ('Carteret', 0.0675), ('Caswell', 0.0675), ('Catawba', 0.0700), ('Chatham', 0.0700), ('Cherokee', 0.0700),
  ('Chowan', 0.0675), ('Clay', 0.0700), ('Cleveland', 0.0675), ('Columbus', 0.0675), ('Craven', 0.0675),
  ('Cumberland', 0.0700), ('Currituck', 0.0675), ('Dare', 0.0675), ('Davidson', 0.0700), ('Davie', 0.0675),
  ('Duplin', 0.0700), ('Durham', 0.0750), ('Edgecombe', 0.0700), ('Forsyth', 0.0700), ('Franklin', 0.0675),
  ('Gaston', 0.0700), ('Gates', 0.0675), ('Graham', 0.0700), ('Granville', 0.0675), ('Greene', 0.0700),
  ('Guilford', 0.0675), ('Halifax', 0.0700), ('Harnett', 0.0700), ('Haywood', 0.0700), ('Henderson', 0.0675),
  ('Hertford', 0.0700), ('Hoke', 0.0675), ('Hyde', 0.0675), ('Iredell', 0.0675), ('Jackson', 0.0700),
  ('Johnston', 0.0675), ('Jones', 0.0700), ('Lee', 0.0700), ('Lenoir', 0.0675), ('Lincoln', 0.0700),
  ('Macon', 0.0675), ('Madison', 0.0700), ('Martin', 0.0700), ('McDowell', 0.0675), ('Mecklenburg', 0.0825),
  ('Mitchell', 0.0675), ('Montgomery', 0.0700), ('Moore', 0.0700), ('Nash', 0.0675), ('New Hanover', 0.0700),
  ('Northampton', 0.0675), ('Onslow', 0.0700), ('Orange', 0.0750), ('Pamlico', 0.0675), ('Pasquotank', 0.0700),
  ('Pender', 0.0675), ('Perquimans', 0.0675), ('Person', 0.0675), ('Pitt', 0.0700), ('Polk', 0.0675),
  ('Randolph', 0.0700), ('Richmond', 0.0675), ('Robeson', 0.0700), ('Rockingham', 0.0700), ('Rowan', 0.0700),
  ('Rutherford', 0.0700), ('Sampson', 0.0700), ('Scotland', 0.0675), ('Stanly', 0.0700), ('Stokes', 0.0675),
  ('Surry', 0.0700), ('Swain', 0.0700), ('Transylvania', 0.0675), ('Tyrrell', 0.0675), ('Union', 0.0675),
  ('Vance', 0.0675), ('Wake', 0.0725), ('Warren', 0.0675), ('Washington', 0.0700), ('Watauga', 0.0675),
  ('Wayne', 0.0675), ('Wilkes', 0.0700), ('Wilson', 0.0675), ('Yadkin', 0.0675), ('Yancey', 0.0675)
on conflict (county) do update set rate = excluded.rate;

-- 4. Orders
create table if not exists public.orders (
  id                 uuid primary key default gen_random_uuid(),
  order_number       bigint generated always as identity (start with 1001) unique,
  env                text not null check (env in ('sandbox', 'live')),
  -- created: checkout started, not paid.  capturing: payment in progress
  -- pending: PayPal is reviewing it.      review: needs a human look
  status             text not null default 'created'
                     check (status in ('created','capturing','pending','paid','shipped','failed','review')),
  refund             text not null default 'none' check (refund in ('none','partial','full')),
  customer_name      text not null,
  email              text not null,
  address1           text not null,
  address2           text not null default '',
  city               text not null,
  state              text not null,
  zip                text not null,
  county             text,
  items              jsonb not null,   -- what was bought, at the price paid
  subtotal           numeric(10,2) not null,
  shipping           numeric(10,2) not null,
  tax_rate           numeric(6,5) not null default 0,
  tax                numeric(10,2) not null,
  total              numeric(10,2) not null,
  paypal_order_id    text unique,
  paypal_capture_id  text unique,
  stock_taken        boolean not null default false,
  capture_attempt    integer not null default 0,
  capture_started_at timestamptz,
  tracking_number    text,
  note               text not null default '',
  client_hash        text,
  created_at         timestamptz not null default now(),
  paid_at            timestamptz,
  shipped_at         timestamptz
);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_client_idx on public.orders (client_hash, created_at);
alter table public.orders enable row level security;
revoke all on public.orders from anon, authenticated;
grant select on public.orders to authenticated;
drop policy if exists "Admins see orders" on public.orders;
create policy "Admins see orders" on public.orders for select to authenticated using ((select public.is_shop_admin()));

-- 5. Price a basket. Only product ids and quantities come from the browser.
create or replace function public.checkout_quote(p_items jsonb, p_state text, p_county text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.shop_settings; r record; p public.products; q integer;
  lines jsonb := '[]'; sub numeric(10,2) := 0; ship numeric(10,2); tax_r numeric := 0; tax_a numeric(10,2) := 0;
begin
  select * into s from public.shop_settings;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'Your basket is empty.'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'Your basket is empty.'; end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'That basket is too large. Please email us and we will help.'; end if;
  if p_state is null or p_state <> all (array['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY']) then
    raise exception 'Please choose a US state.'; end if;

  for r in select e->>'id' as id, e->>'qty' as qty from jsonb_array_elements(p_items) e order by 1 loop
    if r.id is null or r.id !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or r.qty is null or r.qty !~ '^[0-9]{1,3}$' or r.qty::int = 0 then
      raise exception 'Something in your basket is not right. Please empty it and add your pieces again.'; end if;
    q := r.qty::int;
    if lines @> jsonb_build_array(jsonb_build_object('product_id', r.id)) then
      raise exception 'Something in your basket is not right. Please empty it and add your pieces again.'; end if;
    select * into p from public.products where id = r.id::uuid and active;
    if not found then raise exception 'A piece in your basket is no longer available. Please go back to the shop and check your basket.'; end if;
    if p.price <= 0 then raise exception '"%" can''t be ordered online yet.', p.name; end if;
    if p.stock <= 0 then raise exception '"%" has just sold out. Please remove it from your basket.', p.name; end if;
    if p.stock < q then raise exception 'Only % of "%" left. Please change the quantity in your basket.', p.stock, p.name; end if;
    lines := lines || jsonb_build_object('product_id', p.id, 'name', p.name, 'price', p.price, 'qty', q);
    sub := sub + p.price * q;
  end loop;

  ship := case when sub >= s.free_shipping_over then 0 else s.shipping_flat end;
  if p_state = 'NC' then
    select rate into tax_r from public.nc_tax_rates where county = p_county;
    if not found then raise exception 'Please choose your North Carolina county.'; end if;
    tax_a := round((sub + ship) * tax_r, 2);   -- NC also taxes delivery charges
  end if;
  return jsonb_build_object('items', lines, 'subtotal', sub, 'shipping', ship,
    'tax_rate', tax_r, 'tax', tax_a, 'total', sub + ship + tax_a);
end $$;

-- 6. Start an order (not paid yet)
create or replace function public.checkout_create(p_customer jsonb, p_items jsonb, p_client_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m text; q jsonb; o public.orders;
  c_name text := trim(coalesce(p_customer->>'name','')); c_email text := lower(trim(coalesce(p_customer->>'email','')));
  c_a1 text := trim(coalesce(p_customer->>'address1','')); c_a2 text := trim(coalesce(p_customer->>'address2',''));
  c_city text := trim(coalesce(p_customer->>'city','')); c_state text := p_customer->>'state';
  c_zip text := trim(coalesce(p_customer->>'zip',''));
begin
  select mode into m from public.shop_settings;
  if m = 'closed' then raise exception 'Checkout is closed at the moment. Please try again later.'; end if;
  if char_length(c_name) not between 2 and 120 then raise exception 'Please enter your full name.'; end if;
  if char_length(c_email) > 200 or c_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please check your email address.'; end if;
  if char_length(c_a1) not between 3 and 120 or char_length(c_a2) > 120 then raise exception 'Please check your street address.'; end if;
  if char_length(c_city) not between 2 and 80 then raise exception 'Please enter your city.'; end if;
  if c_zip !~ '^[0-9]{5}(-[0-9]{4})?$' then raise exception 'Please check your ZIP code.'; end if;
  -- ZIP codes starting 27 or 28 are always North Carolina, and only North Carolina
  if (c_state = 'NC') <> (left(c_zip, 2) in ('27','28')) then raise exception 'That ZIP code doesn''t match the state. Please check both.'; end if;
  if p_client_hash is not null and (select count(*) from public.orders
      where client_hash = p_client_hash and created_at > now() - interval '10 minutes') >= 15 then
    raise exception 'Too many tries. Please wait ten minutes and try again.'; end if;

  -- checkouts nobody finished are not kept
  delete from public.orders where status in ('created','failed') and created_at < now() - interval '30 days';

  q := public.checkout_quote(p_items, c_state, p_customer->>'county');
  insert into public.orders (env, customer_name, email, address1, address2, city, state, zip, county,
      items, subtotal, shipping, tax_rate, tax, total, client_hash)
    values (m, c_name, c_email, c_a1, c_a2, c_city, c_state, c_zip,
      case when c_state = 'NC' then p_customer->>'county' end,
      q->'items', (q->>'subtotal')::numeric, (q->>'shipping')::numeric, (q->>'tax_rate')::numeric,
      (q->>'tax')::numeric, (q->>'total')::numeric, p_client_hash)
    returning * into o;
  return to_jsonb(o);
end $$;

create or replace function public.checkout_attach(p_order uuid, p_paypal text) returns void
language sql security definer set search_path = '' as $$
  update public.orders set paypal_order_id = p_paypal where id = p_order and status = 'created' and paypal_order_id is null;
$$;

create or replace function public.checkout_get(p_order uuid, p_paypal text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(o) from public.orders o where o.id = p_order or o.paypal_order_id = p_paypal limit 1;
$$;

-- 7. Set stock aside just before taking the money, so the last piece is never sold twice
create or replace function public.checkout_begin(p_paypal text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; r record; have integer; result text := 'go';
begin
  select * into o from public.orders where paypal_order_id = p_paypal for update;
  if not found then raise exception 'We could not find that order.'; end if;
  if o.status = 'created' then
    if o.created_at < now() - interval '3 hours' then raise exception 'This checkout has expired and you have not been charged. Please start again.'; end if;
    for r in select e->>'product_id' as id, e->>'name' as name, (e->>'qty')::int as qty
             from jsonb_array_elements(o.items) e order by 1 loop   -- same order every time: no deadlocks
      select stock into have from public.products where id = r.id::uuid for update;
      if not found or have < r.qty then
        raise exception '"%" has just sold out. You have not been charged.', r.name; end if;
      update public.products set stock = stock - r.qty where id = r.id::uuid;
    end loop;
    update public.orders set status = 'capturing', stock_taken = true, capture_attempt = capture_attempt + 1,
      capture_started_at = now() where id = o.id returning * into o;
  elsif o.status = 'capturing' then
    if o.capture_started_at > now() - interval '60 seconds' then result := 'busy';
    else update public.orders set capture_started_at = now() where id = o.id returning * into o; end if;
  elsif o.status = 'failed' then raise exception 'That payment did not go through. Please start again.';
  else result := 'done'; end if;
  return jsonb_build_object('result', result, 'order', to_jsonb(o));
end $$;

-- 8. Record what PayPal says happened. Safe to call twice.
create or replace function public.checkout_finalize(p_order uuid, p_capture text, p_amount numeric, p_currency text, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; r record; have integer; warn text := '';
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return null; end if;
  if o.status in ('paid','shipped','review') then return to_jsonb(o); end if;
  if not o.stock_taken then
    for r in select e->>'product_id' as id, e->>'name' as name, (e->>'qty')::int as qty
             from jsonb_array_elements(o.items) e order by 1 loop
      select stock into have from public.products where id = r.id::uuid for update;
      if coalesce(have, 0) < r.qty then warn := warn || format('Not enough stock for "%s". ', r.name); end if;
      update public.products set stock = greatest(0, stock - r.qty) where id = r.id::uuid;
    end loop;
  end if;
  if p_amount is distinct from o.total or p_currency is distinct from 'USD' then
    warn := warn || format('PayPal took %s %s but the order total is %s USD. ', p_amount, p_currency, o.total); end if;
  update public.orders set stock_taken = true, paypal_capture_id = p_capture, note = trim(note || ' ' || warn),
    status = case when warn <> '' then 'review' when p_status = 'PENDING' then 'pending' else 'paid' end,
    paid_at = case when p_status = 'PENDING' then null else now() end
    where id = o.id returning * into o;
  return to_jsonb(o);
end $$;

-- 9. The payment failed: put the pieces back on the shelf
create or replace function public.checkout_release(p_order uuid, p_final boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.status not in ('capturing','pending') then return; end if;
  if o.stock_taken then
    update public.products p set stock = p.stock + (e->>'qty')::int
      from jsonb_array_elements(o.items) e where p.id = (e->>'product_id')::uuid; end if;
  update public.orders set stock_taken = false, status = case when p_final then 'failed' else 'created' end where id = o.id;
end $$;

create or replace function public.checkout_refund(p_order uuid, p_full boolean) returns void
language sql security definer set search_path = '' as $$
  update public.orders set refund = case when p_full then 'full' else 'partial' end where id = p_order and refund <> 'full';
$$;

-- 10. Back store buttons (each one checks that you are the shop admin)
create or replace function public.admin_ship_order(p_order uuid, p_tracking text) returns void
language plpgsql security definer set search_path = '' as $$
declare t text := upper(regexp_replace(coalesce(p_tracking,''), '[\s-]', '', 'g'));
begin
  if not public.is_shop_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  if t !~ '^([0-9]{20,22}|[A-Z]{2}[0-9]{9}US)$' then
    raise exception 'That doesn''t look like a USPS tracking number. It is usually 22 digits.'; end if;
  update public.orders set status = 'shipped', tracking_number = t, shipped_at = coalesce(shipped_at, now())
    where id = p_order and status in ('paid','shipped','review') and refund <> 'full';
  if not found then raise exception 'Only paid orders can be marked as shipped.'; end if;
end $$;

create or replace function public.admin_unship_order(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_shop_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  update public.orders set status = 'paid', tracking_number = null, shipped_at = null where id = p_order and status = 'shipped';
end $$;

create or replace function public.admin_clear_test_orders() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_shop_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  update public.products p set stock = p.stock + x.qty from (
    select (e->>'product_id')::uuid as id, sum((e->>'qty')::int)::int as qty
      from public.orders o, jsonb_array_elements(o.items) e where o.env = 'sandbox' and o.stock_taken group by 1) x
    where p.id = x.id;
  delete from public.orders where env = 'sandbox';
  get diagnostics n = row_count;
  return n;
end $$;

-- 11. Who may call what. checkout_* is only for our Edge Function (secret key).
do $$ declare f record; begin
  for f in select p.oid::regprocedure::text as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace and (p.proname like 'checkout\_%' or p.proname like 'admin\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname like 'admin\_%' then execute format('grant execute on function %s to authenticated', f.sig);
    else execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;

-- The back store can change the US shipping price (0 = free)
create or replace function public.admin_set_shipping(p_flat numeric) returns numeric
language plpgsql security definer set search_path = '' as $$
declare v numeric;
begin
  if not public.is_shop_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  if p_flat is null or p_flat < 0 or p_flat > 500 then raise exception 'Enter a price between 0 and 500.'; end if;
  update public.shop_settings set shipping_flat = round(p_flat, 2) where id returning shipping_flat into v;
  return v;
end $$;
revoke all on function public.admin_set_shipping(numeric) from public, anon;
grant execute on function public.admin_set_shipping(numeric) to authenticated;
