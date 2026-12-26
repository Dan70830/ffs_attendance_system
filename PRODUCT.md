# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Principals**: Oversee school-wide attendance sessions, teacher approvals, teacher attendance, student roster, group assignments, and analytical reports.
- **Teachers**: Open and run student attendance kiosks, manage assignment submission kiosks and `0–10` grading, and monitor students in their assigned groups (`Supervisor 1`, `Supervisor 2`, etc.).

## Product Purpose

The **Firm Foundation School (FFS) Attendance System** provides fast, reliable operational attendance tracking, assignment submission recording, and clear attendance/consistency reporting across classes and student groups.

## Positioning

Purpose-built for Firm Foundation School with dedicated full-screen kiosk modes (`Kiosk`, `AssignmentKiosk`, `TeacherKiosk`), strict separation between **Classes** (sessions) and **Student Groups** (supervision cohorts), and role-based access control backed by Supabase.

## Operating Context

- Used on mobile phones, tablets, and desktop browsers during live class sessions and administrative reviews.
- Kiosk modes are operated hands-on during check-in and submission windows.
- Teachers and Principals contact students directly via WhatsApp (`wa.me`) links with optional admin-configured message templates.

## Capabilities and Constraints

- **Design system**: Preserve the FFS teal brand (`#0b5d5b`), Geist typography (`400`, `500`, `600`, `tabular-nums` for numbers), and clean flat hierarchy (no cards-inside-cards, `44px` minimum mobile touch targets).
- **Permissions & privacy**: Principal-only destructive actions and teacher approvals; private `student-photos` bucket (never exposed on unauthenticated public kiosks); confirmation modals for all destructive or undo actions.
- **Anti-slop goal**: Keep every screen free of generic AI UI clutter ("AI slop")—consistent spacing, clear primary actions, and responsive mobile/tablet/desktop layouts.

## Brand Commitments

- **Name**: Firm Foundation School (FFS) Attendance System
- **Primary Brand Color**: `#0b5d5b` (FFS Teal)
- **Typography**: `Geist` (`400` body, `500` names/headings/buttons, `600` page titles only)

## Evidence on Hand

- Architecture and UI tokens documented in `SYSTEM_DESIGN.md` and `PROJECT_CONTEXT.md`.

## Product Principles

1. **Operational speed first**: Kiosks and attendance rooms must be fast and frictionless on mobile and tablet.
2. **Clear hierarchy, zero clutter**: One clear primary action per view, flat dividers over nested cards, and full wrapped student names.
3. **Strict role & data boundaries**: Classes and Groups remain distinct; sensitive actions and private photos stay protected.

## Accessibility & Inclusion

- Minimum `44px × 44px` touch targets on mobile controls and WCAG 2.1 AA focus rings (`#0b5d5b`).
