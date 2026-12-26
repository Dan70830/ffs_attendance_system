import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import {
  ArrowLeftIcon,
  BookOpenIcon,
  CheckCircleIcon,
  CheckIcon,
  SearchIcon,
} from './Icons'
import GroupBadge from './GroupBadge'

export default function AssignmentKiosk({ assignment, profile, onExit }) {
  const [currentAssignment, setCurrentAssignment] = useState(assignment)
  const [students, setStudents] = useState([])
  const [submissionsByStudent, setSubmissionsByStudent] = useState(new Map()) // studentId -> { id, score }
  const [q, setQ] = useState('')
  const [recording, setRecording] = useState(false)
  const [savingScore, setSavingScore] = useState(false)
  const [selectedScore, setSelectedScore] = useState(null)
  const [notice, setNotice] = useState(null) // { type: 'ok' | 'dup' | 'err', submissionId?, studentId?, studentName, score?, text }
  const inputRef = useRef(null)

  const isOpen = currentAssignment?.status === 'open'

  // Load active students + existing submissions for this specific assignment
  useEffect(() => {
    let mounted = true
    async function load() {
      const [studentsRes, subsRes] = await Promise.all([
        supabase
          .from('students')
          .select('id, full_name, matric_no, detail, group_id, student_groups(id, name, color)')
          .eq('active', true)
          .order('full_name'),
        supabase
          .from('assignment_submissions')
          .select('id, student_id, score')
          .eq('assignment_id', assignment.id),
      ])

      if (!mounted) return
      setStudents(studentsRes.data || [])
      const map = new Map()
      for (const row of subsRes.data || []) {
        map.set(row.student_id, { id: row.id, score: row.score })
      }
      setSubmissionsByStudent(map)
    }
    if (assignment?.id) {
      load()
    }
    return () => {
      mounted = false
    }
  }, [assignment?.id])

  // Poll assignment status periodically so kiosk stays accurate if closed
  useEffect(() => {
    let mounted = true
    async function checkStatus() {
      if (!assignment?.id) return
      const { data } = await supabase
        .from('assignments')
        .select('*')
        .eq('id', assignment.id)
        .maybeSingle()
      if (mounted && data) {
        setCurrentAssignment(data)
      }
    }
    const interval = setInterval(checkStatus, 8000)
    return () => {
      mounted = false
      clearInterval(interval)
    }
  }, [assignment?.id])

  // Keep search input focused when returning from notice screen
  function handleNextStudent() {
    setNotice(null)
    setSelectedScore(null)
    setTimeout(() => inputRef.current?.focus(), 20)
  }

  // Search filter (matches name or matric number)
  const term = q.trim().toLowerCase()
  const matches = useMemo(() => {
    if (term.length < 1) return []
    return students
      .filter((s) => {
        const n = s.full_name?.toLowerCase() || ''
        const m = s.matric_no?.toLowerCase() || ''
        return (
          n.startsWith(term) ||
          n.split(/\s+/).some((w) => w.startsWith(term)) ||
          n.includes(term) ||
          m.includes(term)
        )
      })
      .slice(0, 12)
  }, [students, term])

  async function recordSubmission(student) {
    if (recording || !student) return

    // Client-side duplicate check
    const existing = submissionsByStudent.get(student.id)
    if (existing) {
      setSelectedScore(
        existing.score !== null && existing.score !== undefined ? Number(existing.score) : null
      )
      setNotice({
        type: 'dup',
        submissionId: existing.id,
        studentId: student.id,
        studentName: student.full_name,
        score: existing.score,
        text: `${student.full_name} has already submitted ${currentAssignment.title}.`,
      })
      setQ('')
      return
    }

    setRecording(true)

    // Verify assignment is still open
    const { data: latest } = await supabase
      .from('assignments')
      .select('id, status, title')
      .eq('id', currentAssignment.id)
      .maybeSingle()

    if (latest && latest.status !== 'open') {
      setCurrentAssignment((prev) => ({ ...prev, ...latest }))
      setRecording(false)
      setNotice({
        type: 'err',
        studentName: student.full_name,
        text: 'Submissions for this assignment are closed.',
      })
      return
    }

    const { data: inserted, error } = await supabase
      .from('assignment_submissions')
      .insert({
        assignment_id: currentAssignment.id,
        student_id: student.id,
        recorded_by: profile?.id || null,
      })
      .select('id, score')
      .single()

    setRecording(false)
    setQ('')

    if (!error && inserted) {
      setSubmissionsByStudent((prev) => {
        const next = new Map(prev)
        next.set(student.id, { id: inserted.id, score: inserted.score })
        return next
      })
      setSelectedScore(null)
      setNotice({
        type: 'ok',
        submissionId: inserted.id,
        studentId: student.id,
        studentName: student.full_name,
        score: null,
        text: `${student.full_name} — ${currentAssignment.title}`,
      })
    } else if (
      error?.code === '23505' ||
      error?.message?.toLowerCase().includes('duplicate')
    ) {
      setNotice({
        type: 'dup',
        studentId: student.id,
        studentName: student.full_name,
        text: `${student.full_name} has already submitted ${currentAssignment.title}.`,
      })
    } else {
      setNotice({
        type: 'err',
        studentName: student.full_name,
        text: error?.message || 'Could not record submission. Please try again.',
      })
    }
  }

  async function handleSaveScore() {
    if (!notice?.submissionId || savingScore || selectedScore === null) return
    setSavingScore(true)
    const { data, error } = await supabase
      .from('assignment_submissions')
      .update({ score: selectedScore })
      .eq('id', notice.submissionId)
      .select('id, score')

    setSavingScore(false)
    if (error) {
      setNotice((prev) =>
        prev
          ? {
              ...prev,
              scoreSaved: false,
              scoreError: `Could not save score: ${error.message}`,
            }
          : null
      )
    } else if (!data || data.length === 0) {
      setNotice((prev) =>
        prev
          ? {
              ...prev,
              scoreSaved: false,
              scoreError:
                'Score was not saved in the database. Please ensure migration 12_assignment_scores.sql has been run.',
            }
          : null
      )
    } else {
      setSubmissionsByStudent((prev) => {
        const next = new Map(prev)
        if (notice.studentId) {
          next.set(notice.studentId, { id: notice.submissionId, score: selectedScore })
        }
        return next
      })
      setNotice((prev) =>
        prev
          ? {
              ...prev,
              score: selectedScore,
              scoreSaved: true,
              scoreError: null,
            }
          : null
      )
    }
  }

  return (
    <div className="min-h-screen bg-mist flex flex-col">
      {/* Top Kiosk Header */}
      <header className="border-b border-line bg-white px-4 py-3.5 sm:px-8">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink shadow-2xs hover:bg-mist transition-colors cursor-pointer"
          >
            <ArrowLeftIcon className="h-4 w-4 text-ink/60" />
            <span>Exit Kiosk</span>
          </button>

          <div className="text-center min-w-0">
            <div className="flex items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                Submission Kiosk
              </span>
            </div>
            <h1 className="mt-0.5 truncate text-base font-semibold text-ink sm:text-lg">
              {currentAssignment?.title}
            </h1>
          </div>

          <div className="rounded-xl bg-brand/10 px-3 py-1.5 text-right shrink-0">
            <p className="text-[10px] font-medium uppercase tracking-wide text-brand/70">Recorded</p>
            <p className="text-sm font-medium tabular-nums text-brand leading-tight">
              {submissionsByStudent.size} <span className="text-xs font-medium text-brand/70">/ {students.length}</span>
            </p>
          </div>
        </div>
      </header>

      {/* Main Kiosk Workspace */}
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center p-4 sm:p-8">
        {!isOpen ? (
          <div className="rounded-2xl border border-line bg-white p-8 text-center shadow-sm space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-mist text-ink/50">
              <BookOpenIcon className="h-7 w-7" />
            </div>
            <h2 className="text-xl font-medium text-ink">Submission Kiosk Closed</h2>
            <p className="text-sm text-ink/65">
              This assignment is currently closed for submissions. Reopen it from the Assignments page to record more submissions.
            </p>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-dark cursor-pointer"
            >
              Return to Assignments
            </button>
          </div>
        ) : notice ? (
          /* Full-card Confirmation & Manual Scoring Screen */
          <div
            className={`rounded-3xl border-2 bg-white p-7 sm:p-10 text-center shadow-lg transition-all space-y-5 ${
              notice.type === 'ok'
                ? 'border-emerald-300'
                : notice.type === 'dup'
                ? 'border-amber-300'
                : 'border-rose-300'
            }`}
          >
            <div
              className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                notice.type === 'ok'
                  ? 'bg-emerald-100 text-emerald-700'
                  : notice.type === 'dup'
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-rose-100 text-rose-700'
              }`}
            >
              <CheckCircleIcon className="h-8 w-8" />
            </div>

            <div>
              <h2
                className={`text-2xl font-medium sm:text-3xl ${
                  notice.type === 'ok'
                    ? 'text-emerald-800'
                    : notice.type === 'dup'
                    ? 'text-amber-800'
                    : 'text-rose-800'
                }`}
              >
                {notice.type === 'ok'
                  ? 'Submission Recorded'
                  : notice.type === 'dup'
                  ? 'Already Submitted'
                  : 'Not Recorded'}
              </h2>
              <p className="mt-1 text-sm sm:text-base text-ink/80">{notice.text}</p>
            </div>

            {/* Score Selection (0-10) + Explicit Save Score Button */}
            {(notice.type === 'ok' || notice.type === 'dup') && notice.submissionId && (
              <div className="mx-auto max-w-md rounded-2xl border border-line bg-mist/40 p-4 space-y-3">
                {notice.scoreSaved ? (
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-300 px-3.5 py-1 text-xs font-medium tabular-nums text-emerald-800">
                    <CheckIcon className="h-3.5 w-3.5" />
                    <span>Score Saved: {notice.score} / 10</span>
                  </div>
                ) : (
                  <p className="text-[11px] font-medium tabular-nums uppercase tracking-wide text-ink/60">
                    {selectedScore !== null
                      ? `Selected score: ${selectedScore} / 10`
                      : notice.score !== null && notice.score !== undefined
                      ? `Current score: ${notice.score} / 10`
                      : 'Select score out of 10 (optional)'}
                  </p>
                )}

                {notice.scoreError && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
                    {notice.scoreError}
                  </p>
                )}

                <div className="flex flex-wrap justify-center gap-1.5">
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                    const isSelected = selectedScore === num
                    return (
                      <button
                        key={num}
                        type="button"
                        disabled={savingScore}
                        onClick={() => {
                          setSelectedScore(num)
                          setNotice((prev) =>
                            prev ? { ...prev, scoreSaved: false, scoreError: null } : null
                          )
                        }}
                        className={`h-9 w-9 rounded-lg text-xs font-medium tabular-nums transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-brand text-white shadow-sm scale-105'
                            : 'bg-white border border-line text-ink hover:border-brand hover:text-brand'
                        }`}
                      >
                        {num}
                      </button>
                    )
                  })}
                </div>

                {/* Explicit Save Score & Next Student buttons */}
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingScore || selectedScore === null}
                    onClick={handleSaveScore}
                    className="flex-1 min-h-[40px] rounded-xl bg-brand px-4 py-2 text-xs sm:text-sm font-medium text-white shadow-2xs hover:bg-brand-dark disabled:opacity-45 cursor-pointer transition-colors"
                  >
                    {savingScore
                      ? 'Saving score…'
                      : notice.scoreSaved
                      ? '✓ Score Saved'
                      : 'Save Score'}
                  </button>

                  <button
                    type="button"
                    onClick={handleNextStudent}
                    className="flex-1 min-h-[40px] rounded-xl border border-line bg-white px-4 py-2 text-xs sm:text-sm font-medium text-ink hover:bg-mist cursor-pointer transition-colors"
                  >
                    {notice.scoreSaved ? 'Next Student →' : 'Skip / Next Student →'}
                  </button>
                </div>
              </div>
            )}

            {notice.type === 'err' && (
              <button
                type="button"
                onClick={handleNextStudent}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-dark cursor-pointer"
              >
                Try Next Student →
              </button>
            )}
          </div>
        ) : (
          /* Student Search & Instant Recording Card */
          <div className="rounded-3xl border border-line bg-white p-6 sm:p-8 shadow-sm space-y-5">
            <div>
              <h2 className="text-xl font-medium text-ink sm:text-2xl">
                Record Assignment Submission
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-ink/60">
                Type a student&apos;s name or matric number and tap their name to record{' '}
                <span className="font-medium text-ink">{currentAssignment?.title}</span>.
              </p>
            </div>

            {/* Search Input */}
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                <SearchIcon className="h-5 w-5 text-ink/40" />
              </div>
              <input
                ref={inputRef}
                type="text"
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Type student name or matric number…"
                className="w-full rounded-2xl border-2 border-line bg-mist/30 py-3.5 pl-12 pr-10 text-base font-medium text-ink placeholder:text-ink/40 focus:border-brand focus:bg-white focus:outline-hidden transition-colors"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => {
                    setQ('')
                    inputRef.current?.focus()
                  }}
                  className="absolute inset-y-0 right-0 flex items-center pr-4 text-sm font-medium text-ink/40 hover:text-ink cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Search Results */}
            {term.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line bg-mist/25 p-8 text-center text-xs sm:text-sm text-ink/55">
                Start typing a student&apos;s name to record their submission automatically.
              </div>
            ) : matches.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line bg-mist/25 p-8 text-center text-xs sm:text-sm text-ink/55">
                No active student found matching &ldquo;{q}&rdquo;.
              </div>
            ) : (
              <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
                {matches.map((s) => {
                  const sub = submissionsByStudent.get(s.id)
                  const alreadySubmitted = Boolean(sub)
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={recording}
                      onClick={() => recordSubmission(s)}
                      className={`flex w-full items-center justify-between gap-3 p-4 text-left transition-colors cursor-pointer ${
                        alreadySubmitted
                          ? 'bg-emerald-50/40 hover:bg-amber-50/50'
                          : 'hover:bg-brand/5 active:bg-brand/10'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink text-sm sm:text-base truncate">
                            {s.full_name}
                          </span>
                          <GroupBadge group={s.student_groups} size="xs" />
                        </div>
                        <p className="mt-0.5 text-xs tabular-nums text-ink/55">
                          {s.matric_no || 'No matric number'}
                          {s.detail ? ` · ${s.detail}` : ''}
                        </p>
                      </div>

                      {alreadySubmitted ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {sub.score !== null && sub.score !== undefined && (
                            <span className="rounded-full bg-brand/10 px-2.5 py-1 text-xs font-medium tabular-nums text-brand">
                              {sub.score}/10
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
                            <CheckIcon className="h-3.5 w-3.5" />
                            Submitted
                          </span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-white shadow-2xs shrink-0">
                          Record →
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
