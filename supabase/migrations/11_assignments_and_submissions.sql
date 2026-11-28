-- Migration 11: Assignments and Kiosk-Based Submission Tracking
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query)

-- 1. Create assignments table
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  due_date date,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 2. Create assignment_submissions table
create table if not exists public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  recorded_by uuid references public.profiles(id) on delete set null,
  submitted_at timestamptz not null default now()
);

-- Prevent duplicate submissions for the same student and assignment
create unique index if not exists assignment_submissions_unique_idx
  on public.assignment_submissions (assignment_id, student_id);

create index if not exists assignment_submissions_assignment_idx
  on public.assignment_submissions (assignment_id);

create index if not exists assignment_submissions_student_idx
  on public.assignment_submissions (student_id);

-- 3. Enable Row Level Security
alter table public.assignments enable row level security;
alter table public.assignment_submissions enable row level security;

-- Policies for assignments
drop policy if exists "Approved users can read assignments" on public.assignments;
create policy "Approved users can read assignments"
  on public.assignments for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Approved users can insert assignments" on public.assignments;
create policy "Approved users can insert assignments"
  on public.assignments for insert to authenticated
  with check (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Approved users can update assignments" on public.assignments;
create policy "Approved users can update assignments"
  on public.assignments for update to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Principals can delete assignments" on public.assignments;
create policy "Principals can delete assignments"
  on public.assignments for delete to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'principal' and approved = true));

-- Policies for assignment_submissions
drop policy if exists "Approved users can read submissions" on public.assignment_submissions;
create policy "Approved users can read submissions"
  on public.assignment_submissions for select to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

drop policy if exists "Approved users can record submissions" on public.assignment_submissions;
create policy "Approved users can record submissions"
  on public.assignment_submissions for insert to authenticated
  with check (
    exists (select 1 from public.profiles where id = auth.uid() and approved = true)
    and exists (select 1 from public.assignments where id = assignment_id and status = 'open')
  );

drop policy if exists "Approved users can delete submissions" on public.assignment_submissions;
create policy "Approved users can delete submissions"
  on public.assignment_submissions for delete to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

-- 4. Grants
revoke all on public.assignments from anon;
grant select, insert, update, delete on public.assignments to authenticated;

revoke all on public.assignment_submissions from anon;
grant select, insert, delete on public.assignment_submissions to authenticated;
