import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import {
  Brand,
  CheckCircleIcon,
  CheckIcon,
  DoorOpenIcon,
  EyeIcon,
  EyeOffIcon,
  SearchIcon,
  SignOutIcon,
} from './Icons'

function formatKioskDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(`${dateStr}T12:00:00`)
  return d.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Lagos',
  })
}

function getFirstName(fullName) {
  if (!fullName) return 'Teacher'
  const parts = fullName.trim().split(/\s+/)
  return parts[0] || 'Teacher'
}

export default function TeacherKiosk({ event, profile, email, onExit }) {
  const [currentEvent, setCurrentEvent] = useState(event)
  const [teachers, setTeachers] = useState([])
  const [q, setQ] = useState('')
  const [confirmTeacher, setConfirmTeacher] = useState(null)
  const [notice, setNotice] = useState(null)
  const [exiting, setExiting] = useState(false)
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [marking, setMarking] = useState(false)

  const isRoomOpen = currentEvent?.status === 'open'
  const dateLabel = formatKioskDate(currentEvent?.event_date)

  // Load approved teachers (and principals if they also teach)
  useEffect(() => {
    supabase
      .from('profiles')
      .select('id, full_name, email, role')
      .eq('approved', true)
      .order('full_name')
      .then(({ data }) => setTeachers(data || []))
  }, [])

  // Poll event status periodically
  useEffect(() => {
    let mounted = true
    async function checkStatus() {
      if (!event?.id) return
      const { data } = await supabase
        .from('events')
        .select('*')
        .eq('id', event.id)
        .maybeSingle()
      if (mounted && data) {
        setCurrentEvent(data)
      }
    }
    checkStatus()
    const interval = setInterval(checkStatus, 8000)
    return () => {
      mounted = false
      clearInterval(interval)
    }
  }, [event?.id])

  // Auto-reset notice after 2.5s
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => {
      setNotice(null)
    }, 2500)
    return () => clearTimeout(timer)
  }, [notice])

  const term = q.trim().toLowerCase()
  const matches =
    term.length < 2
      ? []
      : teachers
          .filter((t) => {
            const n = t.full_name?.toLowerCase() || ''
            const e = t.email?.toLowerCase() || ''
            return (
              n.startsWith(term) ||
              n.split(/\s+/).some((w) => w.startsWith(term)) ||
              n.includes(term) ||
              e.includes(term)
            )
          })
          .slice(0, 12)

  async function mark(teacher) {
    if (marking || !teacher) return
    setMarking(true)

    const { data: latestEvent } = await supabase
      .from('events')
      .select('status')
      .eq('id', currentEvent.id)
      .maybeSingle()

    if (latestEvent && latestEvent.status !== 'open') {
      setCurrentEvent((prev) => ({ ...prev, ...latestEvent }))
      setConfirmTeacher(null)
      setMarking(false)
      setNotice({
        type: 'err',
        text: 'This attendance room is closed.',
      })
      return
    }

    const { error } = await supabase.from('teacher_attendance').insert({
      event_id: currentEvent.id,
      teacher_id: teacher.id,
      marked_by: profile.id,
    })

    const first = getFirstName(teacher?.full_name)
    const fullName = teacher?.full_name || 'Teacher'

    setConfirmTeacher(null)
    setQ('')
    setMarking(false)

    if (!error) {
      setNotice({
        type: 'ok',
        text: `Thank you, ${first}. Your teacher attendance is marked present.`,
      })
    } else if (
      error.code === '23505' ||
      error.message?.toLowerCase().includes('duplicate')
    ) {
      setNotice({
        type: 'dup',
        text: `${fullName}, you have already marked teacher attendance for this class.`,
      })
    } else if (error.message?.toLowerCase().includes('open')) {
      setNotice({
        type: 'err',
        text: 'This attendance room is closed.',
      })
    } else {
      setNotice({
        type: 'err',
        text: error.message || 'Something went wrong. Please contact the Principal.',
      })
    }
  }

  async function tryExit(e) {
    e.preventDefault()
    if (pwBusy) return
    setPwBusy(true)
    setPwError('')

    const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
    setPwBusy(false)

    if (error) {
      setPwError('Wrong password.')
    } else {
      onExit()
    }
  }

  if (!isRoomOpen) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-mist p-6 text-center">
        <div className="w-full max-w-sm rounded-xl border border-line bg-white p-8 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-mist text-ink/60">
            <DoorOpenIcon className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold text-ink">Class room is closed</h2>
          <p className="mt-2 text-sm text-ink/70">
            Teacher check-in for &ldquo;{currentEvent?.title}&rdquo; is currently closed.
          </p>
          <button
            onClick={() => setExiting(true)}
            className="mt-6 w-full rounded-md bg-brand py-2.5 text-sm font-bold text-white hover:bg-brand-dark cursor-pointer"
          >
            Exit kiosk
          </button>
        </div>

        {exiting && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
            onClick={() => {
              setExiting(false)
              setPw('')
              setPwError('')
            }}
          >
            <form
              onSubmit={tryExit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-xl bg-white p-6 text-left shadow-xl sm:p-7"
            >
              <h2 className="text-lg font-extrabold text-ink">Exit teacher kiosk</h2>
              <p className="mt-1 text-xs text-ink/65">
                Enter Principal password to return to the dashboard.
              </p>

              <div className="relative mt-4">
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  autoFocus
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  placeholder="Principal password"
                  className="w-full rounded-md border border-line px-3.5 py-2.5 pr-10 text-sm focus:border-brand"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-ink/50 hover:text-ink cursor-pointer"
                >
                  {showPw ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                </button>
              </div>
              {pwError && <p className="mt-2 text-xs font-bold text-red">{pwError}</p>}

              <div className="mt-5 flex gap-3">
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="flex-1 rounded-md bg-brand py-2.5 text-sm font-bold text-white hover:bg-brand-dark cursor-pointer"
                >
                  {pwBusy ? 'Checking…' : 'Exit'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExiting(false)
                    setPw('')
                    setPwError('')
                  }}
                  className="flex-1 rounded-md border border-line bg-white py-2.5 text-sm font-semibold text-ink hover:bg-mist cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-mist">
      <header className="flex items-center justify-between border-b border-line bg-white px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Brand />
          <div className="hidden h-5 w-px bg-line sm:block" />
          <div className="hidden sm:flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ok/15 px-2.5 py-0.5 text-xs font-bold text-ok">
              <span className="h-2 w-2 rounded-full bg-ok animate-pulse" />
              Teacher Kiosk Open
            </span>
            <span className="text-xs font-bold text-ink">{currentEvent?.title}</span>
            <span className="text-xs text-ink/55">{dateLabel}</span>
          </div>
        </div>
        <button
          onClick={() => setExiting(true)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-line bg-white px-3 text-xs font-bold text-ink hover:bg-mist cursor-pointer"
        >
          <SignOutIcon className="h-3.5 w-3.5" />
          Exit kiosk
        </button>
      </header>

      <div className="flex items-center justify-between border-b border-line bg-white/80 px-4 py-2 text-xs sm:hidden">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ok/15 px-2 py-0.5 font-bold text-ok">
            <span className="h-1.5 w-1.5 rounded-full bg-ok animate-pulse" />
            Teacher Kiosk
          </span>
          <span className="font-bold text-ink truncate">{currentEvent?.title}</span>
        </div>
        <span className="text-ink/60 shrink-0">{dateLabel}</span>
      </div>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-12">
        {notice ? (
          <div
            onClick={() => setNotice(null)}
            role="status"
            aria-live="polite"
            className="cursor-pointer rounded-xl border border-line bg-white p-8 text-center shadow-sm sm:p-12"
          >
            <div
              className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${
                notice.type === 'ok'
                  ? 'bg-ok/15 text-ok'
                  : notice.type === 'dup'
                  ? 'bg-sun/20 text-ink'
                  : 'bg-red/15 text-red'
              }`}
            >
              <CheckCircleIcon className="h-9 w-9" />
            </div>

            <h2 className="mt-5 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {notice.type === 'ok'
                ? 'Marked present'
                : notice.type === 'dup'
                ? 'Already marked'
                : 'Not recorded'}
            </h2>
            <p className="mt-2 text-base font-medium text-ink/80 sm:text-lg">{notice.text}</p>
            <p className="mt-8 text-xs font-semibold text-ink/50">
              Tap anywhere or wait a moment for the next teacher…
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-white p-6 shadow-sm sm:p-8">
            <h1 className="text-center text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Teacher Check-In
            </h1>
            <p className="mt-2 text-center text-sm text-ink/70 sm:text-base">
              Type your name below for{' '}
              <span className="font-bold text-ink">{currentEvent?.title}</span>.
            </p>

            <div className="relative mt-6">
              <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink/45" />
              <input
                type="search"
                autoFocus
                autoComplete="off"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Start typing your name…"
                aria-label="Search for your teacher name"
                className="min-h-[56px] w-full rounded-lg border-2 border-brand/30 bg-mist/40 pl-12 pr-4 text-lg font-bold text-ink placeholder:font-normal placeholder:text-ink/40 focus:border-brand focus:bg-white sm:text-xl"
              />
            </div>

            {term.length === 1 && (
              <p className="mt-3 text-center text-xs text-ink/55">
                Type at least 2 letters to search…
              </p>
            )}

            {term.length >= 2 && (
              <div className="mt-4">
                {matches.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-line bg-mist/50 p-6 text-center text-sm text-ink/65">
                    No approved teacher found matching &ldquo;{q}&rdquo;.
                  </p>
                ) : (
                  <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                    {matches.map((t) => (
                      <li key={t.id}>
                        <button
                          onClick={() => setConfirmTeacher(t)}
                          className="flex min-h-[60px] w-full items-center justify-between gap-3 bg-white px-4 py-3.5 text-left transition-colors hover:bg-mist active:bg-brand/10 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-lg font-extrabold text-ink">
                              {t.full_name}
                            </p>
                            <p className="text-xs font-medium text-ink/55 capitalize">
                              {t.role}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-md bg-brand px-4 py-2 text-xs font-extrabold text-white">
                            Tap to select
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {confirmTeacher && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
          onClick={() => setConfirmTeacher(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-white p-6 text-center shadow-xl sm:p-8"
          >
            <p className="text-xs font-extrabold uppercase tracking-widest text-brand">
              Confirm your name
            </p>
            <h2 className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl">
              {confirmTeacher.full_name}
            </h2>
            <p className="mt-1.5 text-sm text-ink/65 capitalize">
              {confirmTeacher.role} · {currentEvent?.title}
            </p>

            <p className="mt-6 text-sm text-ink/75">Are you {confirmTeacher.full_name}?</p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                onClick={() => mark(confirmTeacher)}
                disabled={marking}
                className="inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-lg bg-brand px-6 text-base font-extrabold text-white hover:bg-brand-dark active:scale-[0.99] disabled:opacity-60 cursor-pointer"
              >
                <CheckIcon className="h-5 w-5" />
                {marking ? 'Recording…' : 'Yes, mark me present'}
              </button>
              <button
                onClick={() => setConfirmTeacher(null)}
                disabled={marking}
                className="min-h-[46px] w-full rounded-lg border border-line bg-white text-sm font-bold text-ink hover:bg-mist cursor-pointer"
              >
                No, go back
              </button>
            </div>
          </div>
        </div>
      )}

      {exiting && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
          onClick={() => {
            setExiting(false)
            setPw('')
            setPwError('')
          }}
        >
          <form
            onSubmit={tryExit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl sm:p-7"
          >
            <h2 className="text-lg font-extrabold text-ink">Exit teacher kiosk</h2>
            <p className="mt-1 text-xs text-ink/65">
              Enter Principal password to return to the dashboard.
            </p>

            <div className="relative mt-4">
              <input
                type={showPw ? 'text' : 'password'}
                required
                autoFocus
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="Principal password"
                className="w-full rounded-md border border-line px-3.5 py-2.5 pr-10 text-sm focus:border-brand"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-ink/50 hover:text-ink cursor-pointer"
              >
                {showPw ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
              </button>
            </div>
            {pwError && <p className="mt-2 text-xs font-bold text-red">{pwError}</p>}

            <div className="mt-5 flex gap-3">
              <button
                type="submit"
                disabled={pwBusy}
                className="flex-1 rounded-md bg-brand py-2.5 text-sm font-bold text-white hover:bg-brand-dark cursor-pointer"
              >
                {pwBusy ? 'Checking…' : 'Exit'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setExiting(false)
                  setPw('')
                  setPwError('')
                }}
                className="flex-1 rounded-md border border-line bg-white py-2.5 text-sm font-semibold text-ink hover:bg-mist cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
