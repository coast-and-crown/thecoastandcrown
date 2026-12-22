-- The Coast & Crown: database setup
-- Paste this whole file into Supabase > SQL Editor > New query, then click Run.
-- Safe to run more than once.

-- 1. Products and inventory
create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 120),
  category    text not null check (category in ('beauty', 'hair', 'fashion', 'home')),
  price       numeric(10,2) not null check (price >= 0),
  description text not null default '' check (char_length(description) <= 1000),
  image_url   text,
  stock       integer not null default 0 check (stock >= 0),
  active      boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.products drop constraint if exists products_category_check;
alter table public.products add constraint products_category_check check (category in ('beauty', 'hair', 'fashion', 'home'));

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- 2. Who may manage the shop (only accounts listed here)
create table if not exists public.shop_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create or replace function public.is_shop_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shop_admins where user_id = (select auth.uid()));
$$;
revoke all on function public.is_shop_admin() from public;
grant execute on function public.is_shop_admin() to anon, authenticated;

-- 3. Access rules
alter table public.products enable row level security;
alter table public.shop_admins enable row level security;

drop policy if exists "Visitors see active products" on public.products;
create policy "Visitors see active products" on public.products
  for select to anon, authenticated using (active or (select public.is_shop_admin()));

drop policy if exists "Admins add products" on public.products;
create policy "Admins add products" on public.products
  for insert to authenticated with check ((select public.is_shop_admin()));

drop policy if exists "Admins edit products" on public.products;
create policy "Admins edit products" on public.products
  for update to authenticated using ((select public.is_shop_admin())) with check ((select public.is_shop_admin()));

drop policy if exists "Admins delete products" on public.products;
create policy "Admins delete products" on public.products
  for delete to authenticated using ((select public.is_shop_admin()));

drop policy if exists "Admins see admin list" on public.shop_admins;
create policy "Admins see admin list" on public.shop_admins
  for select to authenticated using (user_id = (select auth.uid()));

-- 4. Product photos (anyone can view; only admins can upload or delete)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Admins upload product photos" on storage.objects;
create policy "Admins upload product photos" on storage.objects
  for insert to authenticated with check (bucket_id = 'product-images' and (select public.is_shop_admin()));

drop policy if exists "Admins change product photos" on storage.objects;
create policy "Admins change product photos" on storage.objects
  for update to authenticated using (bucket_id = 'product-images' and (select public.is_shop_admin()));

drop policy if exists "Admins delete product photos" on storage.objects;
create policy "Admins delete product photos" on storage.objects
  for delete to authenticated using (bucket_id = 'product-images' and (select public.is_shop_admin()));

-- 5. Make YOU the admin.
-- First create your login: Authentication > Users > Add user > Create new user
-- (email coastncrown@gmail.com, a password, tick "Auto Confirm User").
-- Then run this line (it does nothing until that user exists):
insert into public.shop_admins (user_id)
select id from auth.users where email = 'coastncrown@gmail.com'
on conflict do nothing;
