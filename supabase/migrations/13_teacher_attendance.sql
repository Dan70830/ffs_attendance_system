-- Migration 13: Teacher Attendance (Separate from Student Attendance, tied to Class Sessions)
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query)

-- 1. Create teacher_attendance table
create table if not exists public.teacher_attendance (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  marked_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Prevent duplicate teacher check-ins for the same class session
create unique index if not exists teacher_attendance_event_teacher_unique_idx
  on public.teacher_attendance (event_id, teacher_id);

create index if not exists teacher_attendance_event_idx
  on public.teacher_attendance (event_id);

create index if not exists teacher_attendance_teacher_idx
  on public.teacher_attendance (teacher_id);

-- 2. Reuse open-room check on insert
drop trigger if exists trg_check_event_is_open_teacher on public.teacher_attendance;
create trigger trg_check_event_is_open_teacher
  before insert on public.teacher_attendance
  for each row execute function public.check_event_is_open();

-- 3. Row Level Security
alter table public.teacher_attendance enable row level security;

drop policy if exists "Approved users can read teacher attendance" on public.teacher_attendance;
create policy "Approved users can read teacher attendance"
  on public.teacher_attendance for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Approved users can insert teacher attendance" on public.teacher_attendance;
drop policy if exists "Principals can insert teacher attendance" on public.teacher_attendance;
create policy "Principals can insert teacher attendance"
  on public.teacher_attendance for insert to authenticated
  with check (
    exists (select 1 from public.profiles where id = auth.uid() and role = 'principal' and approved = true)
    and exists (select 1 from public.events where id = event_id and status = 'open')
  );

drop policy if exists "Principals can delete teacher attendance" on public.teacher_attendance;
create policy "Principals can delete teacher attendance"
  on public.teacher_attendance for delete to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'principal' and approved = true));

-- 4. Grants
revoke all on public.teacher_attendance from anon;
grant select, insert, delete on public.teacher_attendance to authenticated;
