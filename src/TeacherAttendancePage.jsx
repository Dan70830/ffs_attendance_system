import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import {
  ArrowLeftIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  DoorOpenIcon,
  DownloadIcon,
  GraduationCapIcon,
  UndoIcon,
} from './Icons'

function formatLagosDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(`${dateStr}T12:00:00`)
  return d.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  })
}

function formatTime(ts) {
  if (!ts) return ''
  return new Date(ts).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Africa/Lagos',
  })
}

export default function TeacherAttendancePage({ profile, onBack, onOpenTeacherKiosk }) {
  const [events, setEvents] = useState([])
  const [teachers, setTeachers] = useState([])
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [tableMissing, setTableMissing] = useState(false)

  const [activeTab, setActiveTab] = useState('sessions') // 'sessions' | 'scoreboard'
  const [selectedEventId, setSelectedEventId] = useState(null)
  const [detailTab, setDetailTab] = useState('present') // 'present' | 'absent'

  // Undo confirmation modal (Principal only)
  const [undoTarget, setUndoTarget] = useState(null)
  const [undoing, setUndoing] = useState(false)

  const isPrincipal = profile?.role === 'principal'

  useEffect(() => {
    let mounted = true
    Promise.all([
      supabase
        .from('events')
        .select('id, title, event_date, status, created_at')
        .order('event_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('profiles')
        .select('id, full_name, email, role')
        .eq('approved', true)
        .order('full_name'),
      supabase
        .from('teacher_attendance')
        .select('id, event_id, teacher_id, created_at')
        .order('created_at', { ascending: false }),
    ]).then(([eRes, tRes, rRes]) => {
      if (!mounted) return
      if (rRes.error && rRes.error.code === 'PGRST205') {
        setTableMissing(true)
      } else {
        setTableMissing(false)
        setRecords(rRes.data || [])
      }
      setEvents(eRes.data || [])
      setTeachers(tRes.data || [])
      setLoading(false)
    })

    return () => {
      mounted = false
    }
  }, [])

  const eligibleEvents = useMemo(
    () =>
      events.filter(
        (e) =>
          e.status !== 'scheduled' || records.some((r) => r.event_id === e.id)
      ),
    [events, records]
  )

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId]
  )

  const sessionRecords = useMemo(
    () => records.filter((r) => r.event_id === selectedEventId),
    [records, selectedEventId]
  )

  const teacherMap = useMemo(
    () => new Map(teachers.map((t) => [t.id, t])),
    [teachers]
  )

  const presentTeacherIds = useMemo(
    () => new Set(sessionRecords.map((r) => r.teacher_id)),
    [sessionRecords]
  )

  const absentTeachers = useMemo(
    () => teachers.filter((t) => !presentTeacherIds.has(t.id)),
    [teachers, presentTeacherIds]
  )

  async function handleUndoRecord(rec) {
    if (!rec) return
    setUndoing(true)
    const { data, error } = await supabase
      .from('teacher_attendance')
      .delete()
      .eq('id', rec.id)
      .select('id')

    setUndoing(false)
    if (error) {
      alert('Could not undo check-in: ' + error.message)
    } else if (!data || data.length === 0) {
      alert('Check-in was not removed (permission blocked).')
    } else {
      setRecords((prev) => prev.filter((r) => r.id !== rec.id))
      setUndoTarget(null)
    }
  }

  function exportCsv() {
    const header = ['Teacher Name', 'Role', 'Classes Attended', 'Total Classes', 'Attendance Rate (%)']
    const total = eligibleEvents.length
    const rows = teachers.map((t) => {
      const attended = eligibleEvents.filter((ev) =>
        records.some((r) => r.event_id === ev.id && r.teacher_id === t.id)
      ).length
      const pct = total > 0 ? Math.round((attended / total) * 100) : 0
      return [t.full_name, t.role, attended, total, pct]
    })
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'teacher_attendance_report.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto w-full space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={selectedEvent ? () => setSelectedEventId(null) : onBack}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink shadow-2xs hover:bg-mist transition-colors cursor-pointer active:scale-95"
        >
          <ArrowLeftIcon className="h-4 w-4 text-ink/60" />
          <span>{selectedEvent ? 'Back to Class Sessions' : 'Back to Dashboard'}</span>
        </button>

        {isPrincipal && !selectedEvent && (
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink shadow-2xs hover:bg-mist cursor-pointer"
          >
            <DownloadIcon className="h-4 w-4" />
            <span>Export CSV</span>
          </button>
        )}
      </div>

      {tableMissing && (
        <div className="rounded-xl border border-sun bg-sun/15 p-4 text-xs font-medium text-ink">
          <p className="text-sm font-medium">Database setup required:</p>
          <p className="mt-1 text-ink/80">
            Please run <code>supabase/migrations/13_teacher_attendance.sql</code> in your Supabase SQL Editor to enable Teacher Attendance.
          </p>
        </div>
      )}

      {/* DETAIL VIEW FOR SELECTED CLASS SESSION */}
      {selectedEvent ? (
        <div className="space-y-5">
          <section className="rounded-2xl border border-line bg-white p-5 sm:p-7 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-semibold text-ink sm:text-3xl">
                  {selectedEvent.title}
                </h1>
                {selectedEvent.status === 'open' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
                    <span className="h-2 w-2 rounded-full bg-emerald-600 animate-pulse" />
                    Room Open
                  </span>
                ) : (
                  <span className="rounded-full bg-mist px-3 py-1 text-xs font-medium text-ink/60">
                    {selectedEvent.status === 'closed' ? 'Closed' : 'Scheduled'}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs sm:text-sm tabular-nums text-ink/60">
                {formatLagosDate(selectedEvent.event_date)} · {sessionRecords.length} of {teachers.length} teachers present
              </p>
            </div>

            {selectedEvent.status === 'open' && (
              <button
                type="button"
                onClick={() => onOpenTeacherKiosk(selectedEvent)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs sm:text-sm font-medium text-white shadow-xs hover:bg-brand-dark cursor-pointer transition-all active:scale-95"
              >
                <DoorOpenIcon className="h-4 w-4" />
                <span>Open Teacher Kiosk</span>
              </button>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-white p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="inline-flex rounded-xl border border-line bg-mist/40 p-1">
              <button
                type="button"
                onClick={() => setDetailTab('present')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                  detailTab === 'present' ? 'bg-white text-ink shadow-2xs' : 'text-ink/60 hover:text-ink'
                }`}
              >
                Present ({sessionRecords.length})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('absent')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                  detailTab === 'absent' ? 'bg-white text-ink shadow-2xs' : 'text-ink/60 hover:text-ink'
                }`}
              >
                Absent ({absentTeachers.length})
              </button>
            </div>

            {detailTab === 'present' ? (
              sessionRecords.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-mist/25 p-8 text-center text-xs text-ink/55">
                  No teachers have checked in for {selectedEvent.title} yet.
                </div>
              ) : (
                <div className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                  {sessionRecords.map((rec) => {
                    const t = teacherMap.get(rec.teacher_id)
                    return (
                      <div key={rec.id} className="flex items-center justify-between gap-3 p-3.5 bg-white">
                        <div>
                          <p className="font-medium text-ink text-sm">{t?.full_name || 'Teacher'}</p>
                          <p className="text-xs text-ink/55 capitalize">
                            {t?.role || 'teacher'} · Checked in at {formatTime(rec.created_at)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                            <CheckCircleIcon className="h-3.5 w-3.5" />
                            Present
                          </span>
                          {isPrincipal && (
                            <button
                              type="button"
                              onClick={() => setUndoTarget({ ...rec, teacherName: t?.full_name })}
                              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 hover:border-rose-200 cursor-pointer"
                            >
                              <UndoIcon className="h-3 w-3" />
                              Undo
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )
            ) : absentTeachers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-mist/25 p-8 text-center text-xs text-ink/55">
                All teachers were present for {selectedEvent.title}!
              </div>
            ) : (
              <div className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                {absentTeachers.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 p-3.5 bg-white">
                    <div>
                      <p className="font-medium text-ink text-sm">{t.full_name}</p>
                      <p className="text-xs text-ink/55 capitalize">{t.role}</p>
                    </div>
                    <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-medium text-rose-700">
                      Absent
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* MAIN TEACHER ATTENDANCE VIEW */
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white shadow-2xs">
                <GraduationCapIcon className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                  Teacher Attendance
                </h1>
                <p className="text-xs sm:text-sm text-ink/60">
                  Kiosk-based teacher check-in tied to class sessions, monitored by the Principal.
                </p>
              </div>
            </div>

            {isPrincipal && (
              <div className="inline-flex rounded-xl border border-line bg-white p-1 self-start">
                <button
                  type="button"
                  onClick={() => setActiveTab('sessions')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                    activeTab === 'sessions' ? 'bg-brand text-white shadow-2xs' : 'text-ink/65 hover:text-ink'
                  }`}
                >
                  Class Sessions ({events.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('scoreboard')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                    activeTab === 'scoreboard' ? 'bg-brand text-white shadow-2xs' : 'text-ink/65 hover:text-ink'
                  }`}
                >
                  Teacher Scoreboard ({teachers.length})
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="rounded-2xl border border-line bg-white p-10 text-center text-sm font-medium text-ink/55">
              Loading teacher attendance…
            </div>
          ) : (!isPrincipal || activeTab === 'sessions') ? (
            events.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center text-xs text-ink/55">
                No class sessions created yet. Create a class session under Attendance first.
              </div>
            ) : (
              <div className="divide-y divide-line rounded-2xl border border-line bg-white overflow-hidden shadow-2xs">
                {events.map((evt) => {
                  const count = records.filter((r) => r.event_id === evt.id).length
                  const isOpen = evt.status === 'open'

                  return (
                    <div
                      key={evt.id}
                      onClick={() => setSelectedEventId(evt.id)}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-mist/40 transition-colors cursor-pointer"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink text-sm sm:text-base">
                            {evt.title}
                          </span>
                          {isOpen ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                              Open
                            </span>
                          ) : (
                            <span className="rounded-full bg-mist px-2.5 py-0.5 text-[11px] font-medium text-ink/60">
                              {evt.status === 'closed' ? 'Closed' : 'Scheduled'}
                            </span>
                          )}
                        </div>
                        <p className="flex items-center gap-1.5 text-xs text-ink/55">
                          <CalendarIcon className="h-3.5 w-3.5" />
                          <span>{formatLagosDate(evt.event_date)}</span>
                          <span>·</span>
                          <span className="font-medium tabular-nums text-brand">
                            {count} / {teachers.length} teachers present
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isOpen && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onOpenTeacherKiosk(evt)
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-dark cursor-pointer transition-colors"
                          >
                            <DoorOpenIcon className="h-3.5 w-3.5" />
                            <span>Open Teacher Kiosk</span>
                          </button>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium text-ink/70">
                          <span>View</span>
                          <ChevronRightIcon className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          ) : (
            /* TEACHER SCOREBOARD */
            <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-mist/60 text-xs font-medium text-ink/60">
                    <tr>
                      <th className="px-5 py-3.5">Teacher Name</th>
                      <th className="px-4 py-3.5">Role</th>
                      <th className="px-4 py-3.5">Attendance Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {teachers.map((t) => {
                      const total = eligibleEvents.length
                      const attended = eligibleEvents.filter((ev) =>
                        records.some((r) => r.event_id === ev.id && r.teacher_id === t.id)
                      ).length
                      const pct = total > 0 ? Math.round((attended / total) * 100) : 0
                      const barColor =
                        pct >= 75 ? 'bg-emerald-600' : pct >= 50 ? 'bg-amber-500' : 'bg-rose-500'

                      return (
                        <tr key={t.id} className="hover:bg-mist/30">
                          <td className="px-5 py-3.5 font-medium text-ink">{t.full_name}</td>
                          <td className="px-4 py-3.5 text-xs font-medium text-ink/60 capitalize">
                            {t.role}
                          </td>
                          <td className="px-4 py-3.5">
                            {total === 0 ? (
                              <span className="text-xs italic text-ink/40">No sessions held yet</span>
                            ) : (
                              <div className="w-44 space-y-1">
                                <div className="flex items-center justify-between text-xs font-medium tabular-nums">
                                  <span className="text-ink">
                                    {attended}/{total} {total === 1 ? 'class' : 'classes'}
                                  </span>
                                  <span className="text-brand">{pct}%</span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-mist">
                                  <div
                                    className={`h-full rounded-full transition-all ${barColor}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* UNDO TEACHER ATTENDANCE CONFIRMATION MODAL */}
      {undoTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs"
          onClick={() => !undoing && setUndoTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 border border-line"
          >
            <div className="flex items-center gap-3 text-rose-600">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 border border-rose-200">
                <UndoIcon className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-medium text-ink">Undo Teacher Check-In</h3>
                <p className="text-xs text-ink/60">Confirm before removing this check-in record.</p>
              </div>
            </div>

            <p className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 text-xs text-rose-900">
              Are you sure you want to remove <strong>{undoTarget.teacherName || 'this teacher'}</strong> from{' '}
              <strong>{selectedEvent?.title}</strong>?
            </p>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                disabled={undoing}
                onClick={() => setUndoTarget(null)}
                className="flex-1 min-h-[42px] rounded-lg border border-line bg-white py-2.5 text-sm font-medium text-ink hover:bg-mist cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={undoing}
                onClick={() => handleUndoRecord(undoTarget)}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-600 py-2.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {undoing ? 'Removing…' : 'Yes, Undo Check-In'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
