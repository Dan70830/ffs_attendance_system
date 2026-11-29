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
  UserPlusIcon,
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
  if (!fullName) return 'Student'
  const trimmed = fullName.trim()
  const parts = trimmed.split(/\s+/)
  return parts[0] || 'Student'
}

function formatMatricEnding(matricNo) {
  if (!matricNo) return null
  const clean = matricNo.trim()
  if (clean.length <= 3) return `Matric ends ${clean}`
  return `Matric ends ${clean.slice(-3)}`
}

export default function Kiosk({ event, profile, email, onExit }) {
  const [currentEvent, setCurrentEvent] = useState(event)
  const [students, setStudents] = useState([])
  const [q, setQ] = useState('')
  const [confirmStudent, setConfirmStudent] = useState(null)
  const [notice, setNotice] = useState(null)
  const [exiting, setExiting] = useState(false)
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [marking, setMarking] = useState(false)

  // Register new student from kiosk (without auto-marking attendance)
  const [showRegister, setShowRegister] = useState(false)
  const [regName, setRegName] = useState('')
  const [regPhone, setRegPhone] = useState('')
  const [regMatric, setRegMatric] = useState('')
  const [regDetail, setRegDetail] = useState('')
  const [regError, setRegError] = useState('')
  const [regSaving, setRegSaving] = useState(false)
  const [regSuccessMsg, setRegSuccessMsg] = useState('')

  const isRoomOpen = currentEvent?.status === 'open'
  const dateLabel = formatKioskDate(currentEvent?.event_date)

  // Load active students
  useEffect(() => {
    supabase
      .from('students')
      .select('id, full_name, detail, matric_no')
      .eq('active', true)
      .order('full_name')
      .then(({ data }) => setStudents(data || []))
  }, [])

  // Keep event status up-to-date in case teacher closes the room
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

  // Automatically reset the full-screen notice after 2.5 seconds
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => {
      setNotice(null)
    }, 2500)
    return () => clearTimeout(timer)
  }, [notice])

  // Search filter: triggers when >= 2 characters typed
  const term = q.trim().toLowerCase()
  const matches =
    term.length < 2
      ? []
      : students
          .filter((s) => {
            const n = s.full_name?.toLowerCase() || ''
            const m = s.matric_no?.toLowerCase() || ''
            return (
              n.startsWith(term) ||
              n.split(/\s+/).some((w) => w.startsWith(term)) ||
              m.startsWith(term) ||
              m.includes(term)
            )
          })
          .slice(0, 12)

  async function mark(s) {
    if (marking || !s) return
    setMarking(true)

    // Re-verify room is open before inserting
    const { data: latestEvent } = await supabase
      .from('events')
      .select('status')
      .eq('id', currentEvent.id)
      .maybeSingle()

    if (latestEvent && latestEvent.status !== 'open') {
      setCurrentEvent(latestEvent)
      setConfirmStudent(null)
      setMarking(false)
      setNotice({
        type: 'err',
        text: 'This attendance room is closed.',
      })
      return
    }

    const { error } = await supabase.from('attendance').insert({
      event_id: currentEvent.id,
      student_id: s.id,
      marked_by: profile.id,
      attendance_date: currentEvent.event_date,
    })

    const first = getFirstName(s?.full_name)
    const fullName = s?.full_name || 'Student'

    setConfirmStudent(null)
    setQ('')
    setMarking(false)

    if (!error) {
      setNotice({
        type: 'ok',
        text: `Thank you, ${first}. You are marked present.`,
      })
    } else if (
      error.code === '23505' ||
      error.message?.toLowerCase().includes('already marked') ||
      error.message?.toLowerCase().includes('duplicate')
    ) {
      setNotice({
        type: 'dup',
        text: `${fullName}, you have already marked attendance for this event.`,
      })
    } else if (error.message?.toLowerCase().includes('open')) {
      setNotice({
        type: 'err',
        text: 'This attendance room is closed.',
      })
    } else {
      setNotice({
        type: 'err',
        text: 'Something went wrong. Please tell your teacher.',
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

  function openRegisterModal() {
    setRegName(q.trim())
    setRegPhone('')
    setRegMatric('')
    setRegDetail('')
    setRegError('')
    setShowRegister(true)
  }

  async function handleRegisterStudent(e) {
    e.preventDefault()
    setRegError('')
    const cleanName = regName.trim()
    const cleanPhone = regPhone.trim() || null
    const cleanMatric = regMatric.trim() || null
    const cleanDetail = regDetail.trim() || null

    if (!cleanName) {
      setRegError('Full name is required.')
      return
    }

    setRegSaving(true)

    if (cleanMatric) {
      const { data: existing } = await supabase
        .from('students')
        .select('id')
        .ilike('matric_no', cleanMatric)
      if (existing && existing.length > 0) {
        setRegError('A student with that matric number already exists.')
        setRegSaving(false)
        return
      }
    }

    const { data: created, error } = await supabase
      .from('students')
      .insert({
        full_name: cleanName,
        phone: cleanPhone,
        matric_no: cleanMatric,
        detail: cleanDetail,
        active: true,
      })
      .select('id, full_name, detail, matric_no')
      .single()

    setRegSaving(false)

    if (error) {
      if (error.code === '23505' || error.message?.toLowerCase().includes('matric')) {
        setRegError('A student with that matric number already exists.')
      } else {
        setRegError(error.message || 'Could not register student. Please ask your teacher.')
      }
    } else if (created) {
      setStudents((prev) =>
        [...prev, created].sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''))
      )
      setShowRegister(false)
      setQ(created.full_name)
      setRegSuccessMsg(`Profile created for ${created.full_name}! Now tap your name below to mark your attendance.`)
      setTimeout(() => setRegSuccessMsg(''), 6000)
    }
  }

  // If room is closed, show closed notice with teacher exit
  if (!isRoomOpen) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-mist p-6 text-center">
        <div className="w-full max-w-sm rounded-xl border border-line bg-white p-8 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-mist text-ink/60">
            <DoorOpenIcon className="h-7 w-7" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold text-ink sm:text-3xl">
            This attendance room is closed.
          </h1>
          <p className="mt-2 text-sm text-ink/70">
            Attendance can only be marked while the room is open.
          </p>
          <button
            type="button"
            onClick={() => setExiting(true)}
            className="mt-6 w-full min-h-[44px] rounded-lg bg-brand py-3 text-sm sm:text-base font-bold text-white shadow-sm hover:bg-brand-dark transition-colors cursor-pointer"
          >
            Teacher exit
          </button>
        </div>

        {exiting && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs">
            <form onSubmit={tryExit} className="w-full max-w-sm rounded-xl bg-white p-6 text-left shadow-2xl">
              <h2 className="text-xl font-extrabold text-ink">Teacher password</h2>
              <p className="mt-1 text-sm text-ink/65">Enter your password to leave the check-in screen.</p>
              <input
                autoFocus
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="Password"
                className="mt-4 w-full rounded-lg border border-line px-4 py-3 text-base focus:border-brand"
              />
              {pwError && <p className="mt-2 text-sm font-semibold text-red">{pwError}</p>}
              <div className="mt-6 flex gap-3">
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="flex-1 min-h-[44px] rounded-lg bg-brand py-2.5 text-sm font-bold text-white hover:bg-brand-dark transition-colors disabled:opacity-50 cursor-pointer"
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
                  className="flex-1 min-h-[44px] rounded-lg border border-line bg-white py-2.5 text-sm font-bold text-ink hover:bg-mist transition-colors cursor-pointer"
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

  // Full screen notices (green on success for 2.5s, yellow on duplicate, red on error)
  if (notice) {
    const isOk = notice.type === 'ok'
    const isDup = notice.type === 'dup'
    const bgColor = isOk
      ? 'bg-ok text-white'
      : isDup
      ? 'bg-sun text-ink'
      : 'bg-red-700 text-white'

    return (
      <div
        className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-200 ${bgColor}`}
      >
        <div className="flex max-w-xl flex-col items-center gap-6">
          {isOk && (
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-white/20 sm:h-32 sm:w-32">
              <CheckIcon className="h-16 w-16 text-white sm:h-20 sm:w-20" />
            </div>
          )}
          {isDup && (
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-ink/10 sm:h-32 sm:w-32">
              <CheckCircleIcon className="h-16 w-16 text-ink sm:h-20 sm:w-20" />
            </div>
          )}
          <h1 className="text-2xl font-black leading-tight sm:text-4xl md:text-5xl">
            {notice.text}
          </h1>
          {isOk && (
            <p className="text-sm font-semibold text-white/80 sm:text-base">
              Attendance recorded successfully.
            </p>
          )}
          {isDup && (
            <p className="text-sm font-bold text-ink/70 sm:text-base">
              You don&apos;t need to check in again.
            </p>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-mist/30">
      {/* Kiosk Minimal Header - no menus, no event lists */}
      <header className="border-b border-line bg-white shadow-2xs">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-8">
          <Brand />
          <span className="rounded-full bg-mist px-3 py-1 text-xs font-bold text-ink/70 sm:text-sm">
            {currentEvent.title} · {dateLabel}
          </span>
        </div>
      </header>

      {/* Main Kiosk Area */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-8 sm:py-14">
        <div className="text-center sm:text-left">
          <h1 className="text-3xl font-black tracking-tight text-ink sm:text-5xl">
            Find your name
          </h1>
          <p className="mt-2 text-base text-ink/65 sm:text-xl">
            Type the first two letters of your name or your matric number.
          </p>
        </div>

        {/* Big Search Input */}
        <div className="relative mt-6 sm:mt-8">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 sm:pl-5">
            <SearchIcon className="h-6 w-6 text-ink/40" />
          </div>
          <input
            autoFocus
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Start typing your name or matric number…"
            className="w-full rounded-xl border-2 border-line bg-white py-4 pl-12 pr-12 text-lg font-medium text-ink transition-colors placeholder:text-ink/40 focus:border-brand sm:py-5 sm:pl-14 sm:pr-14 sm:text-2xl"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ('')}
              className="absolute inset-y-0 right-0 flex items-center pr-4 text-ink/40 hover:text-ink sm:pr-5 cursor-pointer"
              aria-label="Clear search"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-mist text-sm font-bold">
                ✕
              </span>
            </button>
          )}
        </div>

        {/* Newly Registered Student Prompt */}
        {regSuccessMsg && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800 flex items-center gap-2.5">
            <CheckCircleIcon className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>{regSuccessMsg}</span>
          </div>
        )}

        {/* Matching Student Results */}
        {term.length >= 2 && matches.length > 0 && (
          <div className="mt-6 sm:mt-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-ink/70 sm:text-base">
                Tap your name to check in
              </p>
              <button
                type="button"
                onClick={openRegisterModal}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-brand hover:underline cursor-pointer"
              >
                <UserPlusIcon className="h-4 w-4" />
                <span>Not in the list? Register here</span>
              </button>
            </div>
            <ul className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {matches.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setConfirmStudent(s)}
                    disabled={marking}
                    className="group flex min-h-[72px] w-full flex-col justify-center rounded-xl border border-line bg-white p-4 text-left shadow-2xs transition-all hover:border-brand hover:shadow-xs focus:border-brand active:scale-[0.99] cursor-pointer sm:p-5"
                  >
                    <span className="text-lg font-extrabold text-ink group-hover:text-brand sm:text-xl">
                      {s.full_name}
                    </span>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium sm:text-sm">
                      {s.matric_no ? (
                        <span className="font-semibold text-brand">
                          {formatMatricEnding(s.matric_no)}
                        </span>
                      ) : (
                        <span className="italic text-ink/40">No matric number yet</span>
                      )}
                      {s.matric_no && s.detail && (
                        <span className="text-ink/30">·</span>
                      )}
                      {s.detail && (
                        <span className="text-ink/70">{s.detail}</span>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Empty state when query is >= 2 letters but no matches */}
        {term.length >= 2 && matches.length === 0 && (
          <div className="mt-8 rounded-xl border border-line bg-white p-6 text-center shadow-2xs sm:p-8 space-y-4">
            <div>
              <p className="text-base font-bold text-ink sm:text-lg">
                No student found matching &ldquo;{q}&rdquo;
              </p>
              <p className="mt-1 text-sm text-ink/60">
                Check the spelling, or register as a new student to mark your attendance.
              </p>
            </div>
            <button
              type="button"
              onClick={openRegisterModal}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-extrabold text-white shadow-xs hover:bg-brand-dark transition-all cursor-pointer active:scale-95"
            >
              <UserPlusIcon className="h-4 w-4" />
              <span>Register New Student</span>
            </button>
          </div>
        )}
      </main>

      {/* Confirmation Modal */}
      {confirmStudent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs"
          onClick={() => !marking && setConfirmStudent(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl sm:p-8"
          >
            <div className="text-center">
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-brand/10 text-brand">
                <CheckCircleIcon className="h-8 w-8" />
              </span>
              <h2 className="mt-4 text-2xl font-extrabold text-ink sm:text-3xl">
                Confirm your name
              </h2>
              <p className="mt-1 text-sm text-ink/60">
                Please verify that these details belong to you before marking attendance.
              </p>
            </div>

            <div className="mt-6 rounded-xl border border-brand/20 bg-mist/50 p-5 text-center sm:p-6">
              <p className="text-2xl font-black text-ink sm:text-3xl">
                {confirmStudent.full_name}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm sm:text-base">
                {confirmStudent.matric_no ? (
                  <span className="inline-flex items-center rounded-lg border border-line bg-white px-3 py-1 font-bold text-brand shadow-2xs">
                    {formatMatricEnding(confirmStudent.matric_no)}
                  </span>
                ) : (
                  <span className="text-xs italic text-ink/40">No matric number yet</span>
                )}
                {confirmStudent.detail && (
                  <span className="inline-flex items-center rounded-lg border border-line bg-white px-3 py-1 font-semibold text-ink/80 shadow-2xs">
                    {confirmStudent.detail}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={marking}
                onClick={() => mark(confirmStudent)}
                className="flex h-12 items-center justify-center gap-2 rounded-lg bg-ok px-4 text-sm sm:text-base font-extrabold text-white shadow-sm hover:bg-ok/90 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                <CheckIcon className="h-5 w-5" />
                {marking ? 'Marking…' : 'Yes, mark me present'}
              </button>
              <button
                type="button"
                disabled={marking}
                onClick={() => setConfirmStudent(null)}
                className="flex h-12 items-center justify-center rounded-lg border border-line bg-white px-4 text-sm sm:text-base font-bold text-ink/80 hover:bg-mist active:scale-[0.98] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer with Discreet Teacher Exit */}
      <footer className="mx-auto w-full max-w-4xl px-4 pb-6 pt-4 sm:px-8">
        <button
          type="button"
          onClick={() => setExiting(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold text-ink/75 hover:bg-mist hover:text-ink transition-colors cursor-pointer"
        >
          <SignOutIcon className="h-4 w-4" /> Teacher exit
        </button>
      </footer>

      {/* Teacher Exit Password Modal */}
      {exiting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs">
          <form
            onSubmit={tryExit}
            className="w-full max-w-sm rounded-xl bg-white p-6 shadow-2xl sm:p-7"
          >
            <h2 className="text-xl font-extrabold text-ink">Teacher password</h2>
            <p className="mt-1 text-sm text-ink/65">
              Enter your password to leave the check-in screen.
            </p>
            <div className="relative mt-4">
              <input
                autoFocus
                type={showPw ? 'text' : 'password'}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="Your password"
                className="w-full rounded-lg border border-line pl-4 pr-11 py-3 text-base focus:border-brand"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-ink/45 hover:text-ink transition-colors cursor-pointer"
                aria-label={showPw ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {showPw ? <EyeOffIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
              </button>
            </div>
            {pwError && <p className="mt-2 text-sm font-semibold text-red">{pwError}</p>}
            <div className="mt-6 flex gap-3">
              <button
                type="submit"
                disabled={pwBusy}
                className="flex-1 min-h-[44px] rounded-lg bg-brand py-2.5 text-sm font-bold text-white hover:bg-brand-dark transition-colors disabled:opacity-50 cursor-pointer"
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
                className="flex-1 min-h-[44px] rounded-lg border border-line bg-white py-2.5 text-sm font-bold text-ink hover:bg-mist transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Register New Student Modal (creates student only; does NOT auto-mark attendance) */}
      {showRegister && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs"
          onClick={() => !regSaving && setShowRegister(false)}
        >
          <form
            onSubmit={handleRegisterStudent}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl sm:p-7 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-brand">
                <UserPlusIcon className="h-5 w-5" />
                <h2 className="text-lg font-black text-ink">Register New Student</h2>
              </div>
              <button
                type="button"
                disabled={regSaving}
                onClick={() => setShowRegister(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-mist text-ink/60 hover:text-ink cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-ink/65">
              Create your student profile below, then tap your name on the kiosk screen to mark your attendance.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ink/80" htmlFor="kiosk-reg-name">
                  Full Name *
                </label>
                <input
                  id="kiosk-reg-name"
                  required
                  autoFocus
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Samuel Ade"
                  className="mt-1 w-full rounded-lg border border-line px-3.5 py-2.5 text-sm font-medium focus:border-brand focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink/80" htmlFor="kiosk-reg-phone">
                  Phone / WhatsApp Number <span className="font-normal text-ink/50">(optional)</span>
                </label>
                <input
                  id="kiosk-reg-phone"
                  type="tel"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="e.g. 08103569660"
                  className="mt-1 w-full rounded-lg border border-line px-3.5 py-2.5 text-sm font-medium focus:border-brand focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink/80" htmlFor="kiosk-reg-matric">
                  Matric Number <span className="font-normal text-ink/50">(optional)</span>
                </label>
                <input
                  id="kiosk-reg-matric"
                  value={regMatric}
                  onChange={(e) => setRegMatric(e.target.value)}
                  placeholder="e.g. FFS-042"
                  className="mt-1 w-full rounded-lg border border-line px-3.5 py-2.5 text-sm font-medium focus:border-brand focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink/80" htmlFor="kiosk-reg-detail">
                  Class / Detail <span className="font-normal text-ink/50">(optional)</span>
                </label>
                <input
                  id="kiosk-reg-detail"
                  value={regDetail}
                  onChange={(e) => setRegDetail(e.target.value)}
                  placeholder="e.g. Senior Class"
                  className="mt-1 w-full rounded-lg border border-line px-3.5 py-2.5 text-sm font-medium focus:border-brand focus:outline-hidden"
                />
              </div>
            </div>

            {regError && <p className="text-xs font-bold text-rose-600">{regError}</p>}

            <div className="flex gap-3 pt-1">
              <button
                type="submit"
                disabled={regSaving}
                className="flex-1 min-h-[44px] rounded-xl bg-brand py-2.5 text-sm font-bold text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
              >
                {regSaving ? 'Creating profile…' : 'Create Profile'}
              </button>
              <button
                type="button"
                disabled={regSaving}
                onClick={() => setShowRegister(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-line bg-white py-2.5 text-sm font-semibold text-ink hover:bg-mist cursor-pointer"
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
