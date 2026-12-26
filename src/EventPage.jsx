import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ArrowLeftIcon, DoorOpenIcon, UndoIcon, ArrowRightIcon, TrashIcon } from './Icons'
import GroupBadge from './GroupBadge'
import StudentAvatar from './StudentAvatar'
import { resolveStudentPhotoUrls } from './photoUtils'

function formatEventDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(`${dateStr}T12:00:00`)
  return d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  })
}

function formatCheckInTime(timestamp) {
  if (!timestamp) return ''
  return new Date(timestamp).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Africa/Lagos',
  })
}

export default function EventPage({ eventId, onBack, onOpenKiosk, profile }) {
  const [event, setEvent] = useState(null)
  const [attendance, setAttendance] = useState([])
  const [photoUrlMap, setPhotoUrlMap] = useState(new Map())
  const [loading, setLoading] = useState(true)
  const [actionBusy, setActionBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [infoMsg, setInfoMsg] = useState('')
  const [undoTarget, setUndoTarget] = useState(null)
  const [undoing, setUndoing] = useState(false)

  const isPrincipal = profile?.role === 'principal'

  async function handleDeleteEvent() {
    if (
      !window.confirm(
        `Are you sure you want to delete "${event.title}" and its attendance check-in records? This action cannot be undone.`
      )
    ) {
      return
    }
    setActionBusy(true)
    const { data, error } = await supabase
      .from('events')
      .delete()
      .eq('id', eventId)
      .select('id')
    if (error) {
      setErrorMsg('Could not delete session: ' + error.message)
      setActionBusy(false)
    } else if (!data || data.length === 0) {
      setErrorMsg(
        'Session was not deleted in the database (permission blocked). Please ensure supabase/migrations/05_production_security_hardening.sql has been applied.'
      )
      setActionBusy(false)
    } else {
      onBack()
    }
  }

  async function loadEventData() {
    // Load event
    const { data: eData, error: eErr } = await supabase
      .from('events')
      .select('*')
      .eq('id', eventId)
      .maybeSingle()

    if (!eErr && eData) {
      setEvent(eData)
    }

    // Load students present at this event with historical group tracking
    const { data: aData } = await supabase
      .from('attendance')
      .select(
        'id, created_at, group_id, student_groups(id, name, color), students(id, full_name, matric_no, detail, photo_path, student_groups(id, name, color))'
      )
      .eq('event_id', eventId)
      .order('created_at', { ascending: false })

    const list = aData || []
    setAttendance(list)
    const urls = await resolveStudentPhotoUrls(list.map((r) => r.students?.photo_path))
    setPhotoUrlMap(urls)
    setLoading(false)
  }

  useEffect(() => {
    let mounted = true

    async function init() {
      setLoading(true)
      const { data: eData } = await supabase
        .from('events')
        .select('*')
        .eq('id', eventId)
        .maybeSingle()

      if (!mounted) return
      if (eData) setEvent(eData)

      const { data: aData } = await supabase
        .from('attendance')
        .select(
          'id, created_at, group_id, student_groups(id, name, color), students(id, full_name, matric_no, detail, photo_path, student_groups(id, name, color))'
        )
        .eq('event_id', eventId)
        .order('created_at', { ascending: false })

      if (!mounted) return
      const list = aData || []
      setAttendance(list)
      const urls = await resolveStudentPhotoUrls(list.map((r) => r.students?.photo_path))
      if (mounted) setPhotoUrlMap(urls)
      setLoading(false)
    }

    if (eventId) {
      init()
    }

    return () => {
      mounted = false
    }
  }, [eventId])

  function showInfo(msg) {
    setInfoMsg(msg)
    setTimeout(() => setInfoMsg(''), 4000)
  }

  function showError(msg) {
    setErrorMsg(msg)
    setTimeout(() => setErrorMsg(''), 5000)
  }

  async function handleOpenRoom() {
    if (event?.status === 'closed' && !isPrincipal) {
      showError('Only the Principal can reopen a closed attendance room.')
      return
    }

    setErrorMsg('')
    setActionBusy(true)

    // Check if another room is already open
    const { data: openEvents } = await supabase
      .from('events')
      .select('id, title')
      .eq('status', 'open')
      .neq('id', eventId)

    if (openEvents && openEvents.length > 0) {
      setErrorMsg(`Another attendance room ("${openEvents[0].title}") is already open. Close it first before opening this room.`)
      setActionBusy(false)
      return
    }

    const { error } = await supabase
      .from('events')
      .update({
        status: 'open',
        opened_at: new Date().toISOString(),
      })
      .eq('id', eventId)

    setActionBusy(false)

    if (error) {
      if (error.code === '23505' || error.message?.toLowerCase().includes('already open')) {
        showError('Another attendance room is already open. Close it first.')
      } else {
        showError(error.message || 'Could not open the attendance room. Please try again.')
      }
    } else {
      showInfo('Attendance room is now open.')
      loadEventData()
    }
  }

  async function handleCloseRoom() {
    if (!isPrincipal) {
      showError('Only the Principal can close an attendance room.')
      return
    }

    setErrorMsg('')
    setActionBusy(true)

    const { error } = await supabase
      .from('events')
      .update({
        status: 'closed',
        closed_at: new Date().toISOString(),
      })
      .eq('id', eventId)

    setActionBusy(false)

    if (error) {
      showError(error.message || 'Could not close the attendance room. Please try again.')
    } else {
      showInfo('Attendance room has been closed.')
      loadEventData()
    }
  }

  async function handleUndo(record) {
    if (!record) return
    setUndoing(true)
    const { data, error } = await supabase
      .from('attendance')
      .delete()
      .eq('id', record.id)
      .select('id')
    setUndoing(false)

    if (error) {
      showError('Could not undo attendance: ' + error.message)
    } else if (!data || data.length === 0) {
      showError('Attendance record was not removed (permission blocked).')
    } else {
      setUndoTarget(null)
      loadEventData()
    }
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto w-full space-y-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink shadow-2xs hover:bg-mist transition-colors cursor-pointer active:scale-95"
        >
          <ArrowLeftIcon className="h-4 w-4 text-ink/60" />
          <span>Back to Dashboard</span>
        </button>
      </div>

      <div className="space-y-6">
        {loading ? (
          <div className="py-12 text-center text-sm font-medium text-ink/60">
            Loading event details…
          </div>
        ) : !event ? (
          <div className="rounded-xl border border-line bg-white p-8 text-center">
            <h2 className="text-xl font-medium text-ink">Event not found</h2>
            <p className="mt-2 text-sm text-ink/70">
              The requested event could not be found.
            </p>
            <button
              onClick={onBack}
              className="mt-6 min-h-[38px] rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-dark cursor-pointer"
            >
              Return to home
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Event Header Information */}
            <div className="rounded-xl border border-line bg-white p-5 shadow-2xs sm:p-7">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-2xl font-semibold text-ink sm:text-3xl">{event.title}</h1>
                    {event.status === 'open' && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-ok/15 px-3 py-1 text-xs font-medium text-ok">
                        <span className="h-2 w-2 rounded-full bg-ok animate-pulse" />
                        Room open
                      </span>
                    )}
                    {event.status === 'scheduled' && (
                      <span className="rounded-full bg-mist px-3 py-1 text-xs font-medium text-ink/70">
                        Scheduled
                      </span>
                    )}
                    {event.status === 'closed' && (
                      <span className="rounded-full bg-mist px-3 py-1 text-xs font-medium text-ink/50">
                        Room closed
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-ink/65 sm:text-sm">
                    {formatEventDate(event.event_date)}
                  </p>
                </div>
              </div>

              {errorMsg && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs sm:text-sm font-medium text-red-700">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="mt-4 rounded-xl border border-line bg-mist/60 p-4 text-xs sm:text-sm font-medium text-brand">
                  {infoMsg}
                </div>
              )}

              {/* Status Action Buttons */}
              <div className="mt-6 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center">
                {event.status === 'open' ? (
                  <>
                    <button
                      onClick={() => onOpenKiosk(event)}
                      className="flex min-h-[48px] flex-1 items-center justify-center gap-2.5 rounded-lg bg-brand px-6 py-3.5 text-center text-sm font-medium text-white shadow-2xs transition-all hover:bg-brand-dark active:scale-[0.98] sm:text-base cursor-pointer"
                    >
                      <DoorOpenIcon className="h-5 w-5" /> Open check-in screen
                      <ArrowRightIcon className="h-4 w-4" />
                    </button>

                    {isPrincipal ? (
                      <button
                        onClick={handleCloseRoom}
                        disabled={actionBusy}
                        className="min-h-[48px] rounded-lg border border-line bg-white px-5 py-3.5 text-sm font-medium text-ink transition-colors hover:bg-mist active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                      >
                        {actionBusy ? 'Closing…' : 'Close room'}
                      </button>
                    ) : (
                      <span className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-line bg-mist/40 px-4 py-3 text-xs font-medium text-ink/60">
                        Only the Principal can close this room
                      </span>
                    )}

                    {isPrincipal && (
                      <button
                        type="button"
                        onClick={handleDeleteEvent}
                        disabled={actionBusy}
                        className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer transition-colors"
                      >
                        <TrashIcon className="h-4 w-4 text-rose-600" />
                        <span>Delete session</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {event.status === 'closed' && !isPrincipal ? (
                      <div className="flex min-h-[48px] flex-1 items-center justify-center rounded-lg border border-line bg-mist/40 px-5 py-3 text-xs sm:text-sm font-medium text-ink/65">
                        This room is closed. Only the Principal can reopen it.
                      </div>
                    ) : (
                      <button
                        onClick={handleOpenRoom}
                        disabled={actionBusy}
                        className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-brand px-6 py-3.5 text-sm sm:text-base font-medium text-white shadow-2xs transition-all hover:bg-brand-dark active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                      >
                        <DoorOpenIcon className="h-5 w-5" />
                        {actionBusy
                          ? 'Opening…'
                          : event.status === 'closed'
                          ? 'Reopen attendance room'
                          : 'Open attendance room'}
                      </button>
                    )}

                    {isPrincipal && (
                      <button
                        type="button"
                        onClick={handleDeleteEvent}
                        disabled={actionBusy}
                        className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer transition-colors"
                      >
                        <TrashIcon className="h-4 w-4 text-rose-600" />
                        <span>Delete session</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Students Present Section */}
            <section className="rounded-xl border border-line bg-white p-5 shadow-2xs sm:p-6">
              <div className="flex items-baseline justify-between">
                <div>
                  <h2 className="text-xl font-medium text-ink">Students present</h2>
                  <p className="mt-0.5 text-xs text-ink/60">
                    Checked in through the kiosk for this event.
                  </p>
                </div>
                <span className="text-2xl font-medium tabular-nums text-brand">
                  {attendance.length}
                </span>
              </div>

              {attendance.length === 0 ? (
                <p className="mt-4 rounded-lg border border-dashed border-line bg-mist/50 p-6 text-sm text-ink/60">
                  {event.status === 'open'
                    ? 'Nobody has checked in yet. Open the check-in screen and hand the device to students.'
                    : 'Nobody checked in for this event.'}
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-line border-t border-line">
                  {attendance.map((record) => {
                    const st = record.students
                    const checkInTime = formatCheckInTime(record.created_at)

                    return (
                      <li
                        key={record.id}
                        className="flex items-center justify-between gap-3 py-3.5"
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <StudentAvatar
                            name={st?.full_name}
                            photoPath={st?.photo_path}
                            photoUrl={photoUrlMap.get(st?.photo_path)}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium text-ink">{st?.full_name}</p>
                              <GroupBadge group={record.student_groups || st?.student_groups} size="xs" />
                            </div>
                            <p className="text-xs text-ink/60">
                              {st?.matric_no ? (
                                <span className="font-medium tabular-nums text-ink/80">{st.matric_no}</span>
                              ) : (
                                <span className="italic text-ink/40">No matric number</span>
                              )}
                              {st?.detail && ` · ${st.detail}`}
                              {checkInTime && ` · Checked in at ${checkInTime}`}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => setUndoTarget(record)}
                          className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-red hover:bg-red/10 transition-colors cursor-pointer"
                        >
                          <UndoIcon className="h-3.5 w-3.5" /> Undo
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>

      {/* UNDO ATTENDANCE CONFIRMATION MODAL */}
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
                <h3 className="text-lg font-medium text-ink">Undo Attendance</h3>
                <p className="text-xs text-ink/60">Confirm before removing this check-in record.</p>
              </div>
            </div>

            <p className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 text-xs text-rose-900">
              Are you sure you want to remove <strong>{undoTarget.students?.full_name || 'this student'}</strong> from{' '}
              <strong>{event?.title}</strong>?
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
                onClick={() => handleUndo(undoTarget)}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-600 py-2.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {undoing ? 'Removing…' : 'Yes, Undo Attendance'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

