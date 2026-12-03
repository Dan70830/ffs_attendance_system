-- Migration 14: Student Profile Photographs (Private Supabase Storage Bucket + photo_path column)
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query)

-- 1. Add nullable photo_path column to public.students (stores storage object key, never raw binary)
alter table public.students
  add column if not exists photo_path text;

-- 2. Create private bucket 'student-photos' (2MB max, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-photos',
  'student-photos',
  false,
  2097152,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
set public = false,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png'];

-- 3. Storage RLS Policies on storage.objects for 'student-photos'
-- Approved Teachers and Principals can view all student photographs via signed URLs
drop policy if exists "Approved users can view student photos" on storage.objects;
create policy "Approved users can view student photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'student-photos'
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and approved = true
    )
  );

-- Approved Teachers and Principals can upload/update student photographs
drop policy if exists "Approved users can upload student photos" on storage.objects;
create policy "Approved users can upload student photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'student-photos'
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and approved = true
    )
  );

drop policy if exists "Approved users can update student photos" on storage.objects;
create policy "Approved users can update student photos"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'student-photos'
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and approved = true
    )
  );

-- Only Principals can delete student photographs from storage
drop policy if exists "Principals can delete student photos" on storage.objects;
create policy "Principals can delete student photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'student-photos'
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'principal' and approved = true
    )
  );
