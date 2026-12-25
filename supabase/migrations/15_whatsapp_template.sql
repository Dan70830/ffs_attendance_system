-- Migration 15: Admin-Customizable WhatsApp Message Template
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query)

-- 1. Key-value app settings table for optional system templates
create table if not exists public.app_settings (
  key text primary key,
  value text,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 2. Row Level Security
alter table public.app_settings enable row level security;

-- All approved Teachers and Principals can read settings (to prefill WhatsApp links)
drop policy if exists "Approved users can read app settings" on public.app_settings;
create policy "Approved users can read app settings"
  on public.app_settings for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

-- Only Principals (admins) can create, update, or delete settings/templates
drop policy if exists "Principals can insert app settings" on public.app_settings;
create policy "Principals can insert app settings"
  on public.app_settings for insert to authenticated
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'principal' and approved = true));

drop policy if exists "Principals can update app settings" on public.app_settings;
create policy "Principals can update app settings"
  on public.app_settings for update to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'principal' and approved = true))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'principal' and approved = true));

drop policy if exists "Principals can delete app settings" on public.app_settings;
create policy "Principals can delete app settings"
  on public.app_settings for delete to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'principal' and approved = true));

-- 3. Grants
revoke all on public.app_settings from anon;
grant select, insert, update, delete on public.app_settings to authenticated;
