-- Migration 12: Add score (scale of 10) to assignment_submissions
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query)

-- 1. Add score column (0 to 10, allows half-marks like 7.5)
alter table public.assignment_submissions
  add column if not exists score numeric(4,1)
  check (score is null or (score >= 0 and score <= 10));

-- 2. Allow approved teachers and principals to update scores on submissions
drop policy if exists "Approved users can update submissions" on public.assignment_submissions;
create policy "Approved users can update submissions"
  on public.assignment_submissions for update to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and approved = true))
  with check (exists (select 1 from public.profiles where id = auth.uid() and approved = true));

grant update on public.assignment_submissions to authenticated;
