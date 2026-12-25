-- Migration 16: Multiple Group Supervisors & Supervisor Accountability Notes/Catch-Ups
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query)

-- 1. Create group_supervisors table (many-to-many: student_groups <-> profiles)
create table if not exists public.group_supervisors (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.student_groups(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  supervisor_number integer not null default 1,
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists group_supervisors_group_teacher_unique_idx
  on public.group_supervisors (group_id, teacher_id);

create index if not exists group_supervisors_teacher_idx
  on public.group_supervisors (teacher_id);

-- 2. Backfill existing lead_teacher_id into group_supervisors as Supervisor 1
insert into public.group_supervisors (group_id, teacher_id, supervisor_number)
select id, lead_teacher_id, 1
from public.student_groups
where lead_teacher_id is not null and active = true
on conflict (group_id, teacher_id) do nothing;

-- 3. Create student_followups table for Absence Notes & Catch-Up Verifications with Supervisor Accountability
create table if not exists public.student_followups (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  event_id uuid references public.events(id) on delete set null,
  group_id uuid references public.student_groups(id) on delete set null,
  action_type text not null check (action_type in ('absence_note', 'catch_up_verified', 'attendance_note')),
  note text,
  performed_by uuid references public.profiles(id) on delete set null,
  supervisor_label text,
  created_at timestamptz not null default now()
);

create index if not exists student_followups_student_idx
  on public.student_followups (student_id, created_at desc);

-- 4. Enable Row Level Security
alter table public.group_supervisors enable row level security;
alter table public.student_followups enable row level security;

-- Policies for group_supervisors
drop policy if exists "Approved users can read group supervisors" on public.group_supervisors;
create policy "Approved users can read group supervisors"
  on public.group_supervisors for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Approved users can manage group supervisors" on public.group_supervisors;
create policy "Approved users can manage group supervisors"
  on public.group_supervisors for insert to authenticated
  with check (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Approved users can update group supervisors" on public.group_supervisors;
create policy "Approved users can update group supervisors"
  on public.group_supervisors for update to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Approved users can delete group supervisors" on public.group_supervisors;
create policy "Approved users can delete group supervisors"
  on public.group_supervisors for delete to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

-- Policies for student_followups
drop policy if exists "Approved users can read student followups" on public.student_followups;
create policy "Approved users can read student followups"
  on public.student_followups for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Approved users can insert student followups" on public.student_followups;
create policy "Approved users can insert student followups"
  on public.student_followups for insert to authenticated
  with check (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Principals or authors can delete student followups" on public.student_followups;
create policy "Principals or authors can delete student followups"
  on public.student_followups for delete to authenticated
  using (
    performed_by = auth.uid()
    or exists (select 1 from public.profiles where id = auth.uid() and role = 'principal' and approved = true)
  );

-- 5. Grants
revoke all on public.group_supervisors from anon;
grant select, insert, update, delete on public.group_supervisors to authenticated;

revoke all on public.student_followups from anon;
grant select, insert, delete on public.student_followups to authenticated;
