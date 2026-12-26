# FFS Attendance System — System Design & UI Design System

This document is the complete technical and visual blueprint for the **Firm Foundation School (FFS) Attendance System**. It covers both the **System Architecture** (application topology, database schema, security/RLS, storage, and kiosk workflows) and the **UI Design System** (color tokens, typography, layout shell, components, and responsive rules).

---

## Part 1: System Architecture & Engineering Design

### 1.1 Tech Stack & Infrastructure
| Layer | Technology | Source / Config |
|---|---|---|
| **Frontend Framework** | React `19.3.1` + Vite `8.3.5` | [`package.json`](package.json), [`vite.config.js`](vite.config.js) |
| **Styling** | Tailwind CSS `4.3.3` (`@tailwindcss/vite`) | [`src/index.css`](src/index.css) |
| **Backend-as-a-Service** | Supabase (PostgreSQL, Auth, RLS, Storage) via `@supabase/supabase-js` `2.118.0` | [`src/supabase.js`](src/supabase.js) |
| **Serverless API** | Vercel Serverless Function (Resend / Webhook email notifications) | [`api/notify-principal.js`](api/notify-principal.js) |
| **Hosting & Routing** | Vercel / Netlify SPA fallback (`/* -> /index.html`) + security headers | [`vercel.json`](vercel.json), [`netlify.toml`](netlify.toml) |
| **Timezone Standard** | `Africa/Lagos` (`UTC+1`) across all dates and timestamps | [`src/supabase.js`](src/supabase.js) (`today()`) |

---

### 1.2 High-Level Architecture

```mermaid
flowchart LR
  User["Principal / Teacher Browser (Mobile, Tablet, Desktop)"] -->|"HTTPS + JWT"| SPA["React + Vite SPA"]
  SPA -->|"Auth / PostgREST (RLS Enforced)"| SupaDB["Supabase PostgreSQL (11 Core Tables)"]
  SPA -->|"Signed URLs & WebP Upload"| SupaStorage["Supabase Private Storage (student-photos)"]
  SPA -->|"POST on Teacher Sign-Up"| NotifyAPI["Vercel Function: /api/notify-principal"]
  NotifyAPI -->|"Transactional Email"| Resend["Resend / Webhook"]
  SPA -->|"Prefilled wa.me/?text= Links"| WhatsApp["WhatsApp DM (Manual Send)"]
```

---

### 1.3 User Roles & Access Matrix

| Role | Account Auth | Approval Gate | Core Capabilities |
|---|---|---|---|
| **Student** | None (never authenticates) | N/A | Interacts only via the standalone Student Check-In Kiosk (`src/Kiosk.jsx`) on a staff device. Can self-register in kiosk without auto-marking attendance. |
| **Unapproved Teacher** | Supabase Auth (`email + password`) | `approved = false` | Locked to `WaitingApproval.jsx`. Zero access to operational data via RLS. |
| **Approved Teacher** | Supabase Auth | `approved = true` | Manage students, create/update groups, open **scheduled** attendance rooms, run Student & Assignment Kiosks, view Reports & Analytics, record absence notes & catch-up verifications for assigned groups. |
| **Principal (Admin)** | Supabase Auth (`role = 'principal'`) | `approved = true` | Full Teacher permissions **plus**: approve/manage/promote teachers, delete students/events/groups/assignments, close & reopen attendance rooms, run **Teacher Attendance** & Teacher Kiosk, bulk-upload student photos, and edit the **WhatsApp Message Template**. |

---

### 1.4 Screen Routing & Workspace Architecture

Routing is state-driven inside [`src/App.jsx`](src/App.jsx) wrapped by [`src/AppLayout.jsx`](src/AppLayout.jsx) (except standalone full-screen kiosks and auth gates):

- **Public / Auth Screens**:
  - `Login.jsx` — Sign in, Create account (notifies principals), Forgot password.
  - `UpdatePassword.jsx` — Password recovery handler (`#type=recovery`).
  - `WaitingApproval.jsx` — Pending teacher approval gate.
- **Authenticated Shell (`AppLayout.jsx`)**:
  - `home` (`overview` tab) — Dashboard Overview (Greeting, Today's Sessions, Compact KPIs, Recent Events, Quick Actions).
  - `home` (`assigned-group` tab) — Dedicated Teacher group roster with inline attendance scores (`attended/total` + progress bar).
  - `home` (`students` tab) — Student Roster (Search, Group & Missing Matric filters, Mobile list / Desktop table, `More` menu for Principals).
  - `attendance` (`AttendancePage.jsx`) — Operational workspace for creating/scheduling sessions, opening rooms, and clearing test sessions.
  - `event` (`EventPage.jsx`) — Session management, Open/Close/Reopen room controls, Present students list, Undo check-in (with confirmation modal).
  - `assignments` (`AssignmentsPage.jsx`) — Create assignments, track `Submitted` vs `Not Submitted`, inline `0–10` grading, WhatsApp reminders.
  - `manage-groups` (`ManageGroups.jsx`) — Create/edit groups, assign multiple supervisors (`Supervisor 1..N`), bulk-assign students.
  - `manage-teachers` (`ManageTeachers.jsx`) — *Principal-only*: Approve pending teachers, revoke access, promote to principal.
  - `teacher-attendance` (`TeacherAttendancePage.jsx`) — *Principal-only*: Teacher attendance per class session, scoreboard, CSV export.
  - `reports` (`ReportsPage.jsx`) — Analytical suite: **Class Analytics** (`ClassTrendChart.jsx`), **Events Breakdown**, **Student Rates** (filterable by rate tier & sortable), **Needs Follow-up**.
  - `student` (`StudentPage.jsx`) — Individual student profile, 720px HD photo upload & full-image lightbox, edit details, **Date Added**, Present/Missed class breakdown, **Supervisor Notes & Catch-Ups**, Principal delete modal.
- **Standalone Full-Screen Kiosks** (no admin sidebar):
  - `kiosk` (`Kiosk.jsx`) — Student Attendance Kiosk (photo-free for privacy, last-3-chars matric hint, register-without-auto-checkin, password-locked exit).
  - `assignment-kiosk` (`AssignmentKiosk.jsx`) — Assignment Submission Kiosk (instant duplicate protection, manual `0–10` score selection + explicit `Save Score` button).
  - `teacher-kiosk` (`TeacherKiosk.jsx`) — *Principal-only* Teacher Check-In Kiosk (password-locked exit).

---

### 1.5 Database Entity-Relationship Design

Defined incrementally across `supabase/migrations/01_*.sql` through `16_*.sql`:

```mermaid
erDiagram
  profiles ||--o{ group_supervisors : "supervises"
  student_groups ||--o{ group_supervisors : "has"
  student_groups ||--o{ students : "contains"
  events ||--o{ attendance : "records"
  students ||--o{ attendance : "marks"
  events ||--o{ teacher_attendance : "tracks"
  profiles ||--o{ teacher_attendance : "checks_in"
  assignments ||--o{ assignment_submissions : "collects"
  students ||--o{ assignment_submissions : "submits"
  students ||--o{ student_followups : "receives"
```

| Table | Primary Key | Key Columns & Constraints | RLS Highlights |
|---|---|---|---|
| `profiles` | `id` (`uuid`) | `full_name`, `email`, `role` (`teacher`/`principal`), `approved` | `trg_enforce_profile_security` blocks self-promotion or self-approval via client. |
| `students` | `id` (`uuid`) | `full_name`, `matric_no` (unique lower-trim), `phone`, `detail`, `photo_path`, `group_id`, `active`, `created_at` | `SELECT/INSERT/UPDATE`: approved staff; `DELETE`: Principal-only. |
| `student_groups` | `id` (`uuid`) | `name` (unique active), `description`, `color`, `lead_teacher_id`, `active` | `SELECT/INSERT/UPDATE`: approved staff; `DELETE`: Principal-only. |
| `group_supervisors` | `id` (`uuid`) | `group_id`, `teacher_id`, `supervisor_number` (`1, 2, 3...`), unique `(group_id, teacher_id)` | Approved staff can read/manage; backfilled from `lead_teacher_id`. |
| `events` | `id` (`uuid`) | `title`, `event_date`, `status` (`scheduled`/`open`/`closed`), `opened_at`, `closed_at` | `only_one_open_room_idx` ensures max 1 open room. `trg_enforce_event_status_permissions` restricts close/reopen to Principals. `DELETE`: Principal-only. |
| `attendance` | `id` (`uuid`) | `event_id`, `student_id`, `marked_by`, `group_id`, unique `(event_id, student_id)` | `trg_check_event_is_open` blocks inserts unless room is `open`. `trg_snapshot_attendance_group` snapshots student's group at check-in time. |
| `teacher_attendance` | `id` (`uuid`) | `event_id`, `teacher_id`, `marked_by`, unique `(event_id, teacher_id)` | `INSERT` & `DELETE` restricted to Principals only; room must be `open`. |
| `assignments` | `id` (`uuid`) | `title`, `description`, `due_date`, `status` (`open`/`closed`), `created_by` | `SELECT/INSERT/UPDATE`: approved staff; `DELETE`: Principal-only. |
| `assignment_submissions` | `id` (`uuid`) | `assignment_id`, `student_id`, `score` (`0..10`), `recorded_by`, unique `(assignment_id, student_id)` | `INSERT` requires assignment `status = 'open'`; `UPDATE` saves scores. |
| `student_followups` | `id` (`uuid`) | `student_id`, `event_id`, `group_id`, `action_type`, `note`, `performed_by`, `supervisor_label` | Accountability log tying each absence note or catch-up verification to a supervisor. |
| `app_settings` | `key` (`text`) | `value`, `updated_by`, `updated_at` (stores `whatsapp_template`) | `SELECT`: approved staff; `INSERT/UPDATE/DELETE`: Principal-only. |

---

### 1.6 Private Storage & Media Pipeline
- **Bucket**: `student-photos` (`public = false`, max `2 MB`, MIME types `image/webp`, `image/jpeg`, `image/png`) defined in [`supabase/migrations/14_student_photos.sql`](supabase/migrations/14_student_photos.sql).
- **Object Key**: `{student_id}/avatar.webp` (`upsert: true`).
- **Client Optimization** ([`src/photoUtils.js`](src/photoUtils.js)): Resizes aspect-preserving up to `720px` longest edge (`imageSmoothingQuality = 'high'`) and encodes as `90%` WebP (~45–90 KB) before upload.
- **Retrieval**: Batch-fetches 1-hour Signed URLs via `createSignedUrls(paths, 3600)` with in-memory TTL caching.
- **Privacy**: Zero `anon` access; student photos are intentionally omitted from `Kiosk.jsx`.

---

### 1.7 Security & Integrity Safeguards
1. **Verified Deletions**: All `.delete()` operations chain `.select('id')` so RLS-blocked deletes never fail silently in UI state.
2. **Confirmation Modals**: Every destructive or undo action (deleting students, sessions, groups, assignments, or undoing attendance/submissions) requires explicit confirmation.
3. **WhatsApp Integration** ([`src/whatsapp.js`](src/whatsapp.js)): Normalizes Nigerian (`08...` -> `2348...`) and international numbers into `https://wa.me/...` links. If an optional `whatsapp_template` exists in `app_settings`, replaces `{{first_name}}` and pre-fills `?text=...` for manual review/send; otherwise falls back to an empty WhatsApp DM.

---

## Part 2: UI Design System & Visual Language

### 2.1 Color Palette & Design Tokens
Defined in `@theme` inside [`src/index.css`](src/index.css):

| Token | Hex Value | Role & Usage |
|---|---|---|
| `--color-brand` | `#0b5d5b` | Primary FFS Teal — primary CTA buttons (`Add student`, `Create event`, `Open Kiosk`), active navigation states, links, matric accents. |
| `--color-brand-dark` | `#084543` | Hover/active state for primary teal buttons. |
| `--color-ink` | `#0d2321` | Deep slate-green text — headings, body copy, table labels (never pure `#000000`). |
| `--color-mist` | `#f2f5f4` | Secondary surface — input backgrounds, table headers, subtle hover rows, secondary badges. |
| **App Canvas** | `#f8faf9` | Main authenticated workspace background ([`src/AppLayout.jsx`](src/AppLayout.jsx)). |
| **Surface** | `#ffffff` | Primary cards, tables, modals, and docked sidebar. |
| `--color-line` | `#d5dedc` | Crisp 1px borders and horizontal dividers (`border-line`, `divide-line`). |
| `--color-ok` | `#1e8e4f` | Success / Present / Live room / High attendance rate indicators. |
| `--color-sun` | `#f5c84c` | Warning / Follow-up highlight / Missing info alert accents. |
| `--color-red` | `#b91c1c` | Destructive actions (`Delete`, `Undo`, `Missed`, error messages). |

**Group Badge Palette** ([`src/ManageGroups.jsx`](src/ManageGroups.jsx) + [`src/GroupBadge.jsx`](src/GroupBadge.jsx)):
- Colors: Teal `#0b5d5b`, Blue `#1d4ed8`, Emerald `#047857`, Amber `#b45309`, Purple `#7c3aed`, Rose `#be123c`, Indigo `#4338ca`, Cyan `#0e7490`.
- Rendered with ~8% opacity background tint (`${color}14`), ~20% opacity border (`${color}35`), a colored indicator dot, and `--color-ink` text for guaranteed contrast.

---

### 2.2 Typography
- **Font Family**: `"Geist"` (weights `400`, `500`, `600` only) with system UI fallbacks across the authenticated workspace and all kiosk modes.
- **Weight Hierarchy Rules**:
  - `400` (`font-normal`): Body text, descriptions, helper copy, and plain dates.
  - `500` (`font-medium`): Names, section headings (`h2`, `h3`, etc.), buttons, labels, and table headers.
  - `600` (`font-semibold`): Page titles (`<h1>`) only (`font-bold`, `font-extrabold`, and `font-black` are excluded codebase-wide).
  - **Tabular Numbers** (`tabular-nums`): Applied to scores, counts, percentages, and matric numbers for crisp vertical alignment.
- **Scale & Hierarchy**:
  - **Page Title**: `text-xl sm:text-2xl font-semibold tracking-tight text-ink`
  - **Section Heading**: `text-base sm:text-lg font-medium text-ink`
  - **KPI Metric Number**: `text-2xl font-medium tabular-nums tracking-tight text-ink`
  - **Body / Table Row**: `text-sm font-normal text-ink` (student names in `font-medium`, wrapping cleanly with `break-words`)
  - **Metadata / Sub-labels**: `text-xs font-normal text-ink/60`
  - **Table / Nav Category Headers**: `text-[11px] font-medium uppercase tracking-wider text-ink/55`

---

### 2.3 Layout Shell & Responsive Breakpoints
- **Desktop (`>= 1024px` / `lg`)**:
  - Permanent sticky left sidebar (`w-64`, `h-screen`, `bg-white`, `border-r border-line`).
  - Main content container (`flex-1`, `max-w-6xl mx-auto`, `p-4 sm:p-6 lg:p-8`).
- **Tablet (`768px` / `md`) & Mobile (`375px`)**:
  - Sticky top header bar with `Brand` mark, user initials pill, and hamburger menu button opening a slide-over navigation drawer.
  - Segmented tab switcher (`Dashboard`, `My Group` for teachers, `Students`) directly beneath the top bar on `< 1024px`.
  - **Data Presentation Rule**:
    - Mobile (`< 768px`): Compact divider-separated list rows (`Avatar` + full wrapped name + group + `44×44px` WhatsApp icon), zero horizontal page overflow.
    - Tablet & Desktop (`>= 768px`): Proper data table (`Name`, `Matric number`, `Group`, `WhatsApp`) under a unified search/filter toolbar.

---

### 2.4 Core UI Component Patterns
1. **Primary Action**: One clear `bg-brand text-white rounded-lg min-h-[44px] font-medium` button per view (`+ Add student`, `Create event`). Secondary utilities sit quietly in a `More` dropdown or outlined `border-line bg-white` button.
2. **Flat Hierarchy (No Cards-Inside-Cards)**: Sections use clean `1px` `border-line` borders and `divide-y divide-line` rows rather than deeply nested tinted boxes.
3. **Interactive Touch Targets & Focus**:
   - Minimum `44px × 44px` touch target height/width on mobile controls.
   - Standardized WCAG 2.1 AA focus ring (`2px solid #0b5d5b`, `2px` offset) via `src/index.css`.
4. **Avatars (`StudentAvatar.jsx`)**: Circular `rounded-full object-cover object-top`, sizes `xs` (`28px`), `sm` (`36px`), `md` (`40px`), `lg` (`56px`), `xl` (`80px`), with `bg-brand/10 text-brand` initials fallback and full-image lightbox on `StudentPage.jsx`.
5. **Data Visualizations**:
   - **Class Attendance Spline Chart** (`ClassTrendChart.jsx`): Smooth cubic Bezier SVG spline (`Golden Amber #f59e0b` or `FFS Teal #0b5d5b`), capped at `max-h-[290px]` on desktop with adaptive floating dark tooltip (`bg-ink/95`).
   - **Progress Bars**: `h-2` or `h-2.5` rounded tracks (`bg-mist`) with semantic fill (`emerald` >= 75%, `amber` 50–74%, `rose` < 50%).
