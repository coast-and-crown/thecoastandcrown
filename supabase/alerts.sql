-- The Coast & Crown: a phone alert for every paid order.
-- Separate from checkout: if an alert fails, the payment is not affected.
create extension if not exists pg_net;
alter table public.orders add column if not exists notified_at timestamptz;

create table if not exists public.alert_devices (
  endpoint text primary key check (endpoint like 'http%' and char_length(endpoint) < 1000),
  p256dh text not null check (char_length(p256dh) < 200), auth text not null check (char_length(auth) < 100),
  user_id uuid not null references auth.users (id) on delete cascade, created_at timestamptz not null default now());
create table if not exists public.alert_keys (id boolean primary key default true check (id), public_key text not null, private_key jsonb not null);
alter table public.alert_devices enable row level security;
alter table public.alert_keys enable row level security;
revoke all on public.alert_devices, public.alert_keys from public, anon, authenticated;

-- used only by the alerts function
create or replace function public.alerts_keys(p_public text, p_private jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_public is not null then insert into public.alert_keys (public_key, private_key) values (p_public, p_private) on conflict do nothing; end if;
  return (select to_jsonb(k) from public.alert_keys k);
end $$;
create or replace function public.alerts_claim(p_order uuid) returns jsonb language sql security definer set search_path = '' as $$
  update public.orders set notified_at = now()
   where id = p_order and status in ('paid','review') and notified_at is null and paid_at > now() - interval '1 day'
   returning jsonb_build_object('order_number', order_number, 'total', total, 'items', items, 'env', env, 'status', status);
$$;
create or replace function public.alerts_devices() returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(d)), '[]') from public.alert_devices d where exists (select 1 from public.shop_admins a where a.user_id = d.user_id);
$$;
create or replace function public.alerts_forget(p_endpoint text) returns void language sql security definer set search_path = '' as $$
  delete from public.alert_devices where endpoint = p_endpoint;
$$;
-- back store buttons
create or replace function public.admin_alerts_on(p_endpoint text, p_p256dh text, p_auth text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_shop_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  insert into public.alert_devices (endpoint, p256dh, auth, user_id) values (p_endpoint, p_p256dh, p_auth, auth.uid())
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id;
end $$;
create or replace function public.admin_alerts_off(p_endpoint text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_shop_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  delete from public.alert_devices where endpoint = p_endpoint;
end $$;

-- when an order becomes paid, wake the alerts function (after the payment is saved)
create or replace function public.alerts_wake() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.notified_at is null then
    begin
      perform net.http_post(url := 'https://cvvnvrjclcekreeodxwo.supabase.co/functions/v1/alerts',
        body := jsonb_build_object('order', new.id), headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then raise warning 'alert not sent: %', sqlerrm; end;
  end if;
  return null;
end $$;
drop trigger if exists orders_alert on public.orders;
create trigger orders_alert after update of status on public.orders for each row
  when (new.status in ('paid','review') and old.status is distinct from new.status and old.status <> 'shipped') execute function public.alerts_wake();

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'alerts\_%' or p.proname like 'admin\_alerts\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname like 'admin\_%' then execute format('grant execute on function %s to authenticated', f.sig);
    elsif f.proname <> 'alerts_wake' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop; end $$;
