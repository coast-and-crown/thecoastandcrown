-- The Coast & Crown: email sign-up list
-- Run after setup.sql. Safe to run more than once.
create table if not exists public.subscribers (
  id         uuid primary key default gen_random_uuid(),
  email      text not null unique check (char_length(email) <= 200),
  created_at timestamptz not null default now()
);
alter table public.subscribers enable row level security;
revoke all on public.subscribers from anon, authenticated;
grant select, delete on public.subscribers to authenticated;
drop policy if exists "Admins see subscribers" on public.subscribers;
create policy "Admins see subscribers" on public.subscribers for select to authenticated using ((select public.is_shop_admin()));
drop policy if exists "Admins remove subscribers" on public.subscribers;
create policy "Admins remove subscribers" on public.subscribers for delete to authenticated using ((select public.is_shop_admin()));

-- Visitors can only add an address. They never learn whether it was already on the list.
create or replace function public.join_list(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if char_length(e) > 200 or e !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' then raise exception 'Please check your email address.'; end if;
  if (select count(*) from public.subscribers where created_at > now() - interval '10 minutes') >= 100 then
    raise exception 'We are very busy right now. Please try again in ten minutes.'; end if;
  insert into public.subscribers (email) values (e) on conflict (email) do nothing;
end $$;
revoke all on function public.join_list(text) from public;
grant execute on function public.join_list(text) to anon, authenticated;
