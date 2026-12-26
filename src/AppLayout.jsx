import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import {
  Brand,
  SignOutIcon,
  UsersIcon,
  CalendarIcon,
  BarChartIcon,
  MenuIcon,
  XIcon,
  DashboardIcon,
  GraduationCapIcon,
  LayersIcon,
  SettingsIcon,
  HelpCircleIcon,
  BookOpenIcon,
  CheckCircleIcon,
} from './Icons'

function getInitials(name) {
  if (!name) return 'U'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export default function AppLayout({
  profile,
  currentScreen,
  currentTab = 'overview',
  onNavigate,
  onSignOut,
  counts = {},
  children,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    if (!mobileMenuOpen) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileMenuOpen])
  const isPrincipal = profile?.role === 'principal'
  const initials = getInitials(profile?.full_name)

  function handleNav(screen, tab) {
    setMobileMenuOpen(false)
    if (onNavigate) {
      onNavigate(screen, tab)
    }
  }

  function handleSignOut() {
    setMobileMenuOpen(false)
    if (onSignOut) {
      onSignOut()
    } else {
      supabase.auth.signOut()
    }
  }

  // Active check helpers
  const isDashboardActive = currentScreen === 'home' && currentTab === 'overview'
  const isAttendanceActive = currentScreen === 'attendance' || currentScreen === 'event'
  const isAssignmentsActive = currentScreen === 'assignments'
  const isAssignedGroupActive = currentScreen === 'home' && currentTab === 'assigned-group'
  const isStudentsActive =
    (currentScreen === 'home' && currentTab === 'students') || currentScreen === 'student'
  const isTeachersActive = currentScreen === 'manage-teachers'
  const isTeacherAttendanceActive = currentScreen === 'teacher-attendance'
  const isGroupsActive = currentScreen === 'manage-groups'
  const isReportsActive = currentScreen === 'reports'

  return (
    <div className="min-h-screen bg-[#f8faf9] text-ink flex flex-col lg:flex-row">
      {/* ============================================================== */}
      {/* DESKTOP PERMANENT DOCKED SIDEBAR (>= 1024px)                  */}
      {/* ============================================================== */}
      <aside className="hidden lg:flex w-64 flex-col justify-between border-r border-line bg-white shrink-0 sticky top-0 h-screen p-5 z-20">
        <div className="space-y-6">
          {/* Brand Logo & Name */}
          <div className="px-1 py-1">
            <Brand />
          </div>

          {/* MAIN Navigation Section */}
          <div>
            <p className="px-3 text-[11px] font-medium uppercase tracking-wider text-ink/40">
              Main
            </p>
            <nav className="mt-2 space-y-1">
              {/* Dashboard */}
              <button
                type="button"
                onClick={() => handleNav('home', 'overview')}
                className={`flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                  isDashboardActive
                    ? 'bg-brand/10 text-brand'
                    : 'text-ink/70 hover:bg-mist hover:text-ink'
                }`}
              >
                <DashboardIcon className="h-4 w-4" />
                <span>Dashboard</span>
              </button>

              {/* Attendance */}
              <button
                type="button"
                onClick={() => handleNav('attendance')}
                className={`flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                  isAttendanceActive
                    ? 'bg-brand/10 text-brand'
                    : 'text-ink/70 hover:bg-mist hover:text-ink'
                }`}
              >
                <CalendarIcon className="h-4 w-4 text-inherit" />
                <span>Attendance</span>
              </button>

              {/* Assignments */}
              <button
                type="button"
                onClick={() => handleNav('assignments')}
                className={`flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                  isAssignmentsActive
                    ? 'bg-brand/10 text-brand'
                    : 'text-ink/70 hover:bg-mist hover:text-ink'
                }`}
              >
                <BookOpenIcon className="h-4 w-4 text-inherit" />
                <span>Assignments</span>
              </button>

              {/* Assigned Group (Between Attendance and Students for Teachers) */}
              {(!isPrincipal || (counts.myAssignedStudentsCount !== undefined && counts.myAssignedStudentsCount > 0)) && (
                <button
                  type="button"
                  onClick={() => handleNav('home', 'assigned-group')}
                  className={`flex w-full min-h-[42px] items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                    isAssignedGroupActive
                      ? 'bg-brand/10 text-brand'
                      : 'text-ink/70 hover:bg-mist hover:text-ink'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <LayersIcon className="h-4 w-4 text-inherit" />
                    <span>Assigned Group</span>
                  </div>
                  {counts.myAssignedStudentsCount !== undefined && counts.myAssignedStudentsCount > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums ${
                        isAssignedGroupActive ? 'bg-brand/15 text-brand' : 'bg-mist text-ink/60'
                      }`}
                    >
                      {counts.myAssignedStudentsCount}
                    </span>
                  )}
                </button>
              )}

              {/* Students */}
              <button
                type="button"
                onClick={() => handleNav('home', 'students')}
                className={`flex w-full min-h-[42px] items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                  isStudentsActive
                    ? 'bg-brand/10 text-brand'
                    : 'text-ink/70 hover:bg-mist hover:text-ink'
                }`}
              >
                <div className="flex items-center gap-3">
                  <UsersIcon className="h-4 w-4" />
                  <span>Students</span>
                </div>
                {counts.students !== undefined && counts.students > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums ${
                      isStudentsActive ? 'bg-brand/15 text-brand' : 'bg-mist text-ink/60'
                    }`}
                  >
                    {counts.students}
                  </span>
                )}
              </button>

              {/* Groups (Principals & Teachers) */}
              <button
                type="button"
                onClick={() => handleNav('manage-groups')}
                className={`flex w-full min-h-[42px] items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                  isGroupsActive
                    ? 'bg-brand/10 text-brand'
                    : 'text-ink/70 hover:bg-mist hover:text-ink'
                }`}
              >
                <div className="flex items-center gap-3">
                  <LayersIcon className="h-4 w-4 text-inherit" />
                  <span>Groups</span>
                </div>
                {counts.groups !== undefined && counts.groups > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums ${
                      isGroupsActive ? 'bg-brand/15 text-brand' : 'bg-mist text-ink/60'
                    }`}
                  >
                    {counts.groups}
                  </span>
                )}
              </button>

              {/* Reports (Principals & Teachers) */}
              <button
                type="button"
                onClick={() => handleNav('reports')}
                className={`flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                  isReportsActive
                    ? 'bg-brand/10 text-brand'
                    : 'text-ink/70 hover:bg-mist hover:text-ink'
                }`}
              >
                <BarChartIcon className="h-4 w-4 text-inherit" />
                <span>Reports</span>
              </button>

              {/* Principal-only: Manage Teachers & Teacher Attendance */}
              {isPrincipal && (
                <>
                  <button
                    type="button"
                    onClick={() => handleNav('manage-teachers')}
                    className={`flex w-full min-h-[42px] items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                      isTeachersActive
                        ? 'bg-brand/10 text-brand'
                        : 'text-ink/70 hover:bg-mist hover:text-ink'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <GraduationCapIcon className="h-4 w-4 text-inherit" />
                      <span>Teachers</span>
                    </div>
                    {counts.pendingTeachers > 0 && (
                      <span className="rounded-full bg-amber-500 text-white text-[10px] font-medium tabular-nums px-2 py-0.5">
                        {counts.pendingTeachers}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNav('teacher-attendance')}
                    className={`flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                      isTeacherAttendanceActive
                        ? 'bg-brand/10 text-brand'
                        : 'text-ink/70 hover:bg-mist hover:text-ink'
                    }`}
                  >
                    <CheckCircleIcon className="h-4 w-4 text-inherit" />
                    <span>Teacher Attendance</span>
                  </button>
                </>
              )}
            </nav>
          </div>

          {/* SYSTEM Navigation Section */}
          <div>
            <p className="px-3 text-[11px] font-medium uppercase tracking-wider text-ink/40">
              System
            </p>
            <nav className="mt-2 space-y-1">
              <button
                type="button"
                onClick={() => {
                  if (isPrincipal) handleNav('manage-teachers')
                }}
                className="flex w-full min-h-[40px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium text-ink/65 transition-all hover:bg-mist hover:text-ink cursor-pointer"
              >
                <SettingsIcon className="h-4 w-4 text-ink/50" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  alert(
                    'Firm Foundation School Attendance System.\nNeed assistance? Contact school admin.'
                  )
                }}
                className="flex w-full min-h-[40px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium text-ink/65 transition-all hover:bg-mist hover:text-ink cursor-pointer"
              >
                <HelpCircleIcon className="h-4 w-4 text-ink/50" />
                <span>Help & Support</span>
              </button>
            </nav>
          </div>
        </div>

        {/* Profile Pill at bottom of Sidebar */}
        <div className="border-t border-line/80 pt-4">
          <div className="flex items-center justify-between rounded-xl p-2 transition-colors hover:bg-mist">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-xs font-medium text-white shadow-2xs">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-ink">
                  {profile?.full_name || 'James Adeniyi'}
                </p>
                <p className="text-[11px] font-medium text-ink/60 capitalize">
                  {isPrincipal ? 'Principal' : 'Teacher'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="rounded-lg p-1.5 text-ink/40 hover:bg-line/50 hover:text-red transition-colors cursor-pointer"
            >
              <SignOutIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ============================================================== */}
      {/* MOBILE & TABLET TOP HEADER + EXPANDABLE NAV (< 1024px)         */}
      {/* ============================================================== */}
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur-md lg:hidden">
        <div className="flex items-center justify-between px-4 py-3 sm:px-6">
          <Brand />
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-mist/60 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-mist active:scale-95 cursor-pointer"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand text-[10px] font-medium text-white">
              {initials}
            </span>
            <span className="capitalize hidden sm:inline">{isPrincipal ? 'Principal' : 'Teacher'}</span>
            {mobileMenuOpen ? (
              <XIcon className="h-4 w-4 text-ink/70" />
            ) : (
              <MenuIcon className="h-4 w-4 text-ink/60" />
            )}
          </button>
        </div>

        {/* Backdrop + Full-width vertically stacked navigation panel */}
        {mobileMenuOpen && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 top-[69px] z-20 bg-ink/20 backdrop-blur-[1px] lg:hidden"
            />
            <nav
              aria-label="Mobile navigation"
              className="relative z-30 w-full max-h-[calc(100vh-69px)] overflow-y-auto border-t border-line bg-white px-4 py-4 sm:px-6 space-y-4"
            >
            {/* User Identity */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-mist/50 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-xs font-medium text-white">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">
                    {profile?.full_name || 'James Adeniyi'}
                  </p>
                  <p className="truncate text-xs text-ink/60">
                    {isPrincipal ? 'Principal Account' : 'Teacher Account'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-red hover:bg-mist transition-colors cursor-pointer"
              >
                <SignOutIcon className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>

            {/* Vertically stacked navigation links */}
            <div className="flex flex-col space-y-1">
              <button
                type="button"
                onClick={() => handleNav('home', 'overview')}
                className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  isDashboardActive ? 'bg-brand/10 text-brand' : 'hover:bg-mist text-ink/75'
                }`}
              >
                <DashboardIcon className="h-4 w-4" />
                <span>Dashboard</span>
              </button>

              <button
                type="button"
                onClick={() => handleNav('attendance')}
                className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  isAttendanceActive ? 'bg-brand/10 text-brand' : 'hover:bg-mist text-ink/75'
                }`}
              >
                <CalendarIcon className="h-4 w-4" />
                <span>Attendance</span>
              </button>

              <button
                type="button"
                onClick={() => handleNav('assignments')}
                className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  isAssignmentsActive ? 'bg-brand/10 text-brand' : 'hover:bg-mist text-ink/75'
                }`}
              >
                <BookOpenIcon className="h-4 w-4" />
                <span>Assignments</span>
              </button>

              {(!isPrincipal || (counts.myAssignedStudentsCount !== undefined && counts.myAssignedStudentsCount > 0)) && (
                <button
                  type="button"
                  onClick={() => handleNav('home', 'assigned-group')}
                  className={`flex w-full min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    isAssignedGroupActive ? 'bg-brand/10 text-brand' : 'hover:bg-mist text-ink/75'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <LayersIcon className="h-4 w-4" />
                    <span>My Group</span>
                  </div>
                  {counts.myAssignedStudentsCount !== undefined && counts.myAssignedStudentsCount > 0 && (
                    <span className="rounded-full bg-mist px-2 py-0.5 text-[10px] font-medium tabular-nums text-ink/60">
                      {counts.myAssignedStudentsCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => handleNav('home', 'students')}
                className={`flex w-full min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  isStudentsActive ? 'bg-brand/10 text-brand' : 'hover:bg-mist text-ink/75'
                }`}
              >
                <div className="flex items-center gap-3">
                  <UsersIcon className="h-4 w-4" />
                  <span>Students Directory</span>
                </div>
                {counts.students !== undefined && counts.students > 0 && (
                  <span className="rounded-full bg-mist px-2 py-0.5 text-[10px] font-medium tabular-nums text-ink/60">
                    {counts.students}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleNav('manage-groups')}
                className={`flex w-full min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  isGroupsActive ? 'bg-brand/10 text-brand' : 'hover:bg-mist text-ink/75'
                }`}
              >
                <div className="flex items-center gap-3">
                  <LayersIcon className="h-4 w-4" />
                  <span>Student Groups</span>
                </div>
                {counts.groups !== undefined && counts.groups > 0 && (
                  <span className="rounded-full bg-mist px-2 py-0.5 text-[10px] font-medium tabular-nums text-ink/60">
                    {counts.groups}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleNav('reports')}
                className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  isReportsActive ? 'bg-brand/10 text-brand' : 'hover:bg-mist text-ink/75'
                }`}
              >
                <BarChartIcon className="h-4 w-4" />
                <span>Reports &amp; Analytics</span>
              </button>

              {isPrincipal && (
                <>
                  <button
                    type="button"
                    onClick={() => handleNav('manage-teachers')}
                    className={`flex w-full min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      isTeachersActive ? 'bg-brand/10 text-brand' : 'hover:bg-mist text-ink/75'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <GraduationCapIcon className="h-4 w-4" />
                      <span>Manage Teachers</span>
                    </div>
                    {counts.pendingTeachers > 0 && (
                      <span className="rounded-full bg-amber-500 text-white text-[10px] font-medium tabular-nums px-2 py-0.5">
                        {counts.pendingTeachers}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNav('teacher-attendance')}
                    className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      isTeacherAttendanceActive ? 'bg-brand/10 text-brand' : 'hover:bg-mist text-ink/75'
                    }`}
                  >
                    <CheckCircleIcon className="h-4 w-4" />
                    <span>Teacher Attendance</span>
                  </button>
                </>
              )}
            </div>
            </nav>
          </>
        )}
      </header>

      {/* ============================================================== */}
      {/* MAIN VIEWPORT                                                  */}
      {/* ============================================================== */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {children}
      </main>
    </div>
  )
}
