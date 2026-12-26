import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import {
  ArrowLeftIcon,
  BookOpenIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  DoorOpenIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  WhatsAppIcon,
} from './Icons'
import GroupBadge from './GroupBadge'
import StudentAvatar from './StudentAvatar'
import { resolveStudentPhotoUrls } from './photoUtils'
import { getWhatsAppUrl, fetchWhatsAppTemplate, formatWhatsAppTemplate } from './whatsapp'

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(`${dateStr}T12:00:00`)
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  })
}

function formatTime(timestamp) {
  if (!timestamp) return ''
  return new Date(timestamp).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Africa/Lagos',
  })
}

export default function AssignmentsPage({ profile, onBack, onOpenKiosk }) {
  const [assignments, setAssignments] = useState([])
  const [students, setStudents] = useState([])
  const [photoUrlMap, setPhotoUrlMap] = useState(new Map())
  const [whatsAppTemplate, setWhatsAppTemplate] = useState('')
  const [loading, setLoading] = useState(true)
  const [tableMissing, setTableMissing] = useState(false)

  // Selected assignment for viewing submissions
  const [selectedId, setSelectedId] = useState(null)
  const [submissions, setSubmissions] = useState([])
  const [loadingSubs, setLoadingSubs] = useState(false)
  const [detailTab, setDetailTab] = useState('submitted') // 'submitted' | 'pending'
  const [detailSearch, setDetailSearch] = useState('')

  // Create assignment modal
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  // Delete assignment modal (Principal only)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // Score editing state: submissionId -> string draft
  const [scoreDrafts, setScoreDrafts] = useState({})
  const [savingScoreId, setSavingScoreId] = useState(null)
  const [savedScoreId, setSavedScoreId] = useState(null)

  // Undo submission confirmation modal
  const [undoTarget, setUndoTarget] = useState(null)
  const [undoing, setUndoing] = useState(false)

  const isPrincipal = profile?.role === 'principal'

  async function loadAssignmentsAndStudents() {
    setLoading(true)
    const [assignRes, studentsRes] = await Promise.all([
      supabase
        .from('assignments')
        .select('id, title, description, due_date, status, created_by, created_at, creator:created_by(full_name), assignment_submissions(id, student_id, score)')
        .order('created_at', { ascending: false }),
      supabase
        .from('students')
        .select('id, full_name, matric_no, phone, detail, photo_path, group_id, student_groups(id, name, color)')
        .eq('active', true)
        .order('full_name'),
    ])

    if (assignRes.error && assignRes.error.code === 'PGRST205') {
      setTableMissing(true)
    } else {
      setTableMissing(false)
      setAssignments(assignRes.data || [])
    }
    const list = studentsRes.data || []
    setStudents(list)
    const urls = await resolveStudentPhotoUrls(list.map((s) => s.photo_path))
    setPhotoUrlMap(urls)
    setLoading(false)
  }

  useEffect(() => {
    let mounted = true
    Promise.all([
      supabase
        .from('assignments')
        .select('id, title, description, due_date, status, created_by, created_at, creator:created_by(full_name), assignment_submissions(id, student_id, score)')
        .order('created_at', { ascending: false }),
      supabase
        .from('students')
        .select('id, full_name, matric_no, phone, detail, photo_path, group_id, student_groups(id, name, color)')
        .eq('active', true)
        .order('full_name'),
    ]).then(([assignRes, studentsRes]) => {
      if (!mounted) return
      if (assignRes.error && assignRes.error.code === 'PGRST205') {
        setTableMissing(true)
      } else {
        setTableMissing(false)
        setAssignments(assignRes.data || [])
      }
      const list = studentsRes.data || []
      setStudents(list)
      resolveStudentPhotoUrls(list.map((s) => s.photo_path)).then((urls) => {
        if (mounted) setPhotoUrlMap(urls)
      })
      setLoading(false)
    })

    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    let mounted = true
    fetchWhatsAppTemplate().then((tpl) => {
      if (mounted) setWhatsAppTemplate(tpl)
    })
    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    if (!selectedId) return
    let mounted = true
    supabase
      .from('assignment_submissions')
      .select('id, submitted_at, score, student_id, recorded_by, recorder:recorded_by(full_name), students(id, full_name, matric_no, phone, detail, photo_path, student_groups(id, name, color))')
      .eq('assignment_id', selectedId)
      .order('submitted_at', { ascending: false })
      .then(({ data }) => {
        if (!mounted) return
        setSubmissions(data || [])
        setScoreDrafts({})
        setLoadingSubs(false)
      })

    return () => {
      mounted = false
    }
  }, [selectedId])

  async function handleCreateAssignment(e) {
    e.preventDefault()
    setFormError('')
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setFormError('Assignment title is required.')
      return
    }

    setSaving(true)
    const { data, error } = await supabase
      .from('assignments')
      .insert({
        title: cleanTitle,
        description: description.trim() || null,
        due_date: dueDate || null,
        status: 'open',
        created_by: profile?.id || null,
      })
      .select('id, title, description, due_date, status, created_by, created_at')
      .single()

    setSaving(false)

    if (error) {
      setFormError(error.message || 'Could not create assignment.')
    } else {
      setTitle('')
      setDescription('')
      setDueDate('')
      setShowCreateModal(false)
      await loadAssignmentsAndStudents()
      if (data) setSelectedId(data.id)
    }
  }

  async function handleToggleStatus(assignment) {
    const nextStatus = assignment.status === 'open' ? 'closed' : 'open'
    const { data, error } = await supabase
      .from('assignments')
      .update({ status: nextStatus })
      .eq('id', assignment.id)
      .select('id, status')

    if (error) {
      alert('Could not update assignment status: ' + error.message)
    } else if (data && data.length > 0) {
      setAssignments((prev) =>
        prev.map((a) => (a.id === assignment.id ? { ...a, status: nextStatus } : a))
      )
    }
  }

  async function handleDeleteAssignment(assignment) {
    if (!assignment) return
    setDeleting(true)
    const { data, error } = await supabase
      .from('assignments')
      .delete()
      .eq('id', assignment.id)
      .select('id')

    setDeleting(false)
    if (error) {
      alert('Could not delete assignment: ' + error.message)
    } else if (!data || data.length === 0) {
      alert('Assignment was not deleted in the database (permission blocked).')
    } else {
      setAssignments((prev) => prev.filter((a) => a.id !== assignment.id))
      if (selectedId === assignment.id) setSelectedId(null)
      setDeleteTarget(null)
    }
  }

  async function handleUndoSubmission(sub) {
    if (!sub) return
    setUndoing(true)
    const { data, error } = await supabase
      .from('assignment_submissions')
      .delete()
      .eq('id', sub.id)
      .select('id')

    setUndoing(false)

    if (error) {
      alert('Could not undo submission: ' + error.message)
    } else if (!data || data.length === 0) {
      alert('Submission was not removed in the database (permission blocked).')
    } else {
      setSubmissions((prev) => prev.filter((s) => s.id !== sub.id))
      setUndoTarget(null)
      loadAssignmentsAndStudents()
    }
  }

  async function handleSaveScore(sub, rawValue) {
    const trimmed = String(rawValue ?? '').trim()
    let parsedScore = null

    if (trimmed !== '') {
      const num = Number(trimmed)
      if (Number.isNaN(num) || num < 0 || num > 10) {
        alert('Score must be between 0 and 10.')
        setScoreDrafts((prev) => ({
          ...prev,
          [sub.id]: sub.score !== null && sub.score !== undefined ? String(sub.score) : '',
        }))
        return
      }
      parsedScore = Math.round(num * 10) / 10
    }

    if (parsedScore === sub.score || (parsedScore === null && sub.score == null)) {
      return
    }

    setSavingScoreId(sub.id)
    const { data, error } = await supabase
      .from('assignment_submissions')
      .update({ score: parsedScore })
      .eq('id', sub.id)
      .select('id, score')

    setSavingScoreId(null)

    if (error) {
      alert('Could not save score: ' + error.message)
    } else if (!data || data.length === 0) {
      alert('Score was not saved in the database. Please ensure migration 12_assignment_scores.sql has been run.')
    } else {
      setSubmissions((prev) =>
        prev.map((item) => (item.id === sub.id ? { ...item, score: parsedScore } : item))
      )
      setScoreDrafts((prev) => {
        const next = { ...prev }
        delete next[sub.id]
        return next
      })
      setSavedScoreId(sub.id)
      setTimeout(() => {
        setSavedScoreId((curr) => (curr === sub.id ? null : curr))
      }, 2500)
    }
  }

  const selectedAssignment = useMemo(
    () => assignments.find((a) => a.id === selectedId) || null,
    [assignments, selectedId]
  )

  const submittedStudentIds = useMemo(
    () => new Set(submissions.map((s) => s.student_id)),
    [submissions]
  )

  const pendingStudents = useMemo(() => {
    const term = detailSearch.trim().toLowerCase()
    return students
      .filter((s) => !submittedStudentIds.has(s.id))
      .filter((s) => {
        if (!term) return true
        return (
          s.full_name?.toLowerCase().includes(term) ||
          s.matric_no?.toLowerCase().includes(term) ||
          s.student_groups?.name?.toLowerCase().includes(term)
        )
      })
  }, [students, submittedStudentIds, detailSearch])

  const filteredSubmissions = useMemo(() => {
    const term = detailSearch.trim().toLowerCase()
    if (!term) return submissions
    return submissions.filter((sub) => {
      const st = sub.students
      return (
        st?.full_name?.toLowerCase().includes(term) ||
        st?.matric_no?.toLowerCase().includes(term) ||
        st?.student_groups?.name?.toLowerCase().includes(term)
      )
    })
  }, [submissions, detailSearch])

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto w-full space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={selectedAssignment ? () => setSelectedId(null) : onBack}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink shadow-2xs hover:bg-mist transition-colors cursor-pointer active:scale-95"
        >
          <ArrowLeftIcon className="h-4 w-4 text-ink/60" />
          <span>{selectedAssignment ? 'Back to Assignments' : 'Back to Dashboard'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFormError('')
            setShowCreateModal(true)
          }}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs sm:text-sm font-medium text-white shadow-2xs hover:bg-brand-dark transition-all cursor-pointer active:scale-95"
        >
          <PlusIcon className="h-4 w-4" />
          <span>Create Assignment</span>
        </button>
      </div>

      {tableMissing && (
        <div className="rounded-xl border border-sun bg-sun/15 p-4 text-xs font-medium text-ink">
          <p className="text-sm font-medium">Database setup required:</p>
          <p className="mt-1 text-ink/80">
            Please run <code>supabase/migrations/11_assignments_and_submissions.sql</code> in your Supabase SQL Editor to enable Assignments.
          </p>
        </div>
      )}

      {/* DETAIL VIEW FOR SELECTED ASSIGNMENT */}
      {selectedAssignment ? (
        <div className="space-y-5">
          <section className="rounded-2xl border border-line bg-white p-5 sm:p-7 shadow-2xs space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-semibold text-ink sm:text-3xl">
                    {selectedAssignment.title}
                  </h1>
                  {selectedAssignment.status === 'open' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
                      <span className="h-2 w-2 rounded-full bg-emerald-600 animate-pulse" />
                      Kiosk Open
                    </span>
                  ) : (
                    <span className="rounded-full bg-mist px-3 py-1 text-xs font-medium text-ink/60">
                      Closed
                    </span>
                  )}
                </div>
                {selectedAssignment.description && (
                  <p className="mt-1.5 text-sm text-ink/70">{selectedAssignment.description}</p>
                )}
                <p className="mt-1 text-xs text-ink/50">
                  Created {formatDate(selectedAssignment.created_at?.slice(0, 10))}
                  {selectedAssignment.creator?.full_name ? ` by ${selectedAssignment.creator.full_name}` : ''}
                  {selectedAssignment.due_date ? ` · Due ${formatDate(selectedAssignment.due_date)}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedAssignment.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => onOpenKiosk(selectedAssignment)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs sm:text-sm font-medium text-white shadow-xs hover:bg-brand-dark transition-all cursor-pointer active:scale-95"
                  >
                    <DoorOpenIcon className="h-4 w-4" />
                    <span>Open Submission Kiosk</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleStatus(selectedAssignment)}
                  className="inline-flex min-h-[42px] items-center rounded-xl border border-line bg-white px-4 py-2.5 text-xs font-medium text-ink hover:bg-mist transition-colors cursor-pointer"
                >
                  {selectedAssignment.status === 'open' ? 'Close submissions' : 'Reopen submissions'}
                </button>
              </div>
            </div>

            {/* Progress & Average Score summary */}
            {(() => {
              const gradedSubs = submissions.filter((s) => s.score !== null && s.score !== undefined)
              const avgScore =
                gradedSubs.length > 0
                  ? (
                      gradedSubs.reduce((sum, s) => sum + Number(s.score), 0) / gradedSubs.length
                    ).toFixed(1)
                  : null

              return (
                <div className="rounded-xl border border-line bg-mist/30 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                    <span className="text-ink/70">Submission Progress</span>
                    <div className="flex flex-wrap items-center gap-3">
                      {avgScore !== null && (
                        <span className="rounded-full bg-brand/10 px-2.5 py-0.5 tabular-nums text-brand">
                          Avg Score: {avgScore} / 10 ({gradedSubs.length} graded)
                        </span>
                      )}
                      <span className="text-brand tabular-nums">
                        {submissions.length} of {students.length} students submitted (
                        {students.length > 0 ? Math.round((submissions.length / students.length) * 100) : 0}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white border border-line/60">
                    <div
                      className="h-full rounded-full bg-brand transition-all"
                      style={{
                        width: `${students.length > 0 ? Math.round((submissions.length / students.length) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              )
            })()}
          </section>

          {/* Submissions & Not Submitted List */}
          <section className="rounded-2xl border border-line bg-white p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="inline-flex rounded-xl border border-line bg-mist/40 p-1">
                <button
                  type="button"
                  onClick={() => setDetailTab('submitted')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                    detailTab === 'submitted'
                      ? 'bg-white text-ink shadow-2xs'
                      : 'text-ink/60 hover:text-ink'
                  }`}
                >
                  Submitted ({submissions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('pending')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                    detailTab === 'pending'
                      ? 'bg-white text-ink shadow-2xs'
                      : 'text-ink/60 hover:text-ink'
                  }`}
                >
                  Not Submitted ({Math.max(students.length - submissions.length, 0)})
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                  <SearchIcon className="h-4 w-4 text-ink/40" />
                </div>
                <input
                  type="text"
                  value={detailSearch}
                  onChange={(e) => setDetailSearch(e.target.value)}
                  placeholder="Search student or group…"
                  className="w-full rounded-xl border border-line bg-white py-2 pl-9 pr-3 text-xs font-medium text-ink focus:border-brand focus:outline-hidden"
                />
              </div>
            </div>

            {loadingSubs ? (
              <div className="py-10 text-center text-xs font-medium text-ink/50">
                Loading submissions…
              </div>
            ) : detailTab === 'submitted' ? (
              filteredSubmissions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-mist/25 p-8 text-center text-xs text-ink/55">
                  No submissions recorded yet for {selectedAssignment.title}.
                </div>
              ) : (
                <div className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                  {filteredSubmissions.map((sub) => {
                    const st = sub.students
                    const currentDraft =
                      scoreDrafts[sub.id] !== undefined
                        ? scoreDrafts[sub.id]
                        : sub.score !== null && sub.score !== undefined
                        ? String(sub.score)
                        : ''

                    return (
                      <div key={sub.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white">
                        <div className="min-w-0 flex items-center gap-3">
                          <StudentAvatar
                            name={st?.full_name}
                            photoPath={st?.photo_path}
                            photoUrl={photoUrlMap.get(st?.photo_path)}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium text-ink text-sm truncate">
                                {st?.full_name || 'Unknown student'}
                              </p>
                              <GroupBadge group={st?.student_groups} size="xs" />
                            </div>
                            <p className="mt-0.5 text-xs text-ink/55">
                              Recorded {formatTime(sub.submitted_at)}
                              {sub.recorder?.full_name ? ` by ${sub.recorder.full_name}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {/* Score out of 10 input */}
                          <div className="inline-flex items-center gap-1 rounded-lg border border-line bg-mist/30 px-2 py-1">
                            <span className="text-[11px] font-medium text-ink/55">Score:</span>
                            <input
                              type="number"
                              min="0"
                              max="10"
                              step="0.5"
                              placeholder="—"
                              disabled={savingScoreId === sub.id}
                              value={currentDraft}
                              onChange={(e) =>
                                setScoreDrafts((prev) => ({
                                  ...prev,
                                  [sub.id]: e.target.value,
                                }))
                              }
                              onBlur={(e) => handleSaveScore(sub, e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.currentTarget.blur()
                                }
                              }}
                              className="w-12 rounded bg-white border border-line px-1.5 py-0.5 text-center text-xs font-medium tabular-nums text-ink focus:border-brand focus:outline-hidden"
                            />
                            <span className="text-[11px] font-medium tabular-nums text-ink/55">/ 10</span>
                            {scoreDrafts[sub.id] !== undefined && (
                              <button
                                type="button"
                                disabled={savingScoreId === sub.id}
                                onClick={() => handleSaveScore(sub, currentDraft)}
                                className="ml-1 rounded bg-brand px-2 py-0.5 text-[10px] font-medium text-white hover:bg-brand-dark cursor-pointer"
                              >
                                {savingScoreId === sub.id ? '…' : 'Save'}
                              </button>
                            )}
                            {savedScoreId === sub.id && scoreDrafts[sub.id] === undefined && (
                              <span className="ml-1 text-[10px] font-medium text-emerald-700">
                                ✓ Saved
                              </span>
                            )}
                          </div>

                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                            <CheckCircleIcon className="h-3.5 w-3.5" />
                            Submitted
                          </span>
                          <button
                            type="button"
                            onClick={() => setUndoTarget(sub)}
                            title="Undo submission"
                            className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-medium text-ink/60 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 cursor-pointer transition-colors"
                          >
                            Undo
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )
            ) : pendingStudents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-mist/25 p-8 text-center text-xs text-ink/55">
                Every student has submitted {selectedAssignment.title}!
              </div>
            ) : (
              <div className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                {pendingStudents.map((st) => (
                  <div key={st.id} className="flex items-center justify-between gap-3 p-3.5 bg-white">
                    <div className="min-w-0 flex items-center gap-3">
                      <StudentAvatar
                        name={st.full_name}
                        photoPath={st.photo_path}
                        photoUrl={photoUrlMap.get(st.photo_path)}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-ink text-sm truncate">{st.full_name}</p>
                          <GroupBadge group={st.student_groups} size="xs" />
                        </div>
                        <p className="mt-0.5 text-xs tabular-nums text-ink/55">
                          {st.matric_no || 'No matric number'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {getWhatsAppUrl(st.phone) && (
                        <a
                          href={getWhatsAppUrl(
                            st.phone,
                            formatWhatsAppTemplate(whatsAppTemplate, st.full_name)
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 transition-colors"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" />
                          <span>Remind</span>
                        </a>
                      )}
                      <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-medium text-rose-700">
                        Pending
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* LIST VIEW OF ALL ASSIGNMENTS */
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white shadow-2xs">
              <BookOpenIcon className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                Assignments &amp; Submissions
              </h1>
              <p className="text-xs sm:text-sm text-ink/60">
                Create assignments and open dedicated submission kiosks for fast student recording.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="rounded-2xl border border-line bg-white p-10 text-center text-sm font-medium text-ink/55">
              Loading assignments…
            </div>
          ) : assignments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand/10 text-brand">
                <BookOpenIcon className="h-6 w-6" />
              </div>
              <h2 className="text-base font-medium text-ink">No assignments created yet</h2>
              <p className="text-xs text-ink/60 max-w-md mx-auto">
                Create an assignment (for example, &ldquo;Assignment 1&rdquo;) and activate its submission kiosk so teachers can record student submissions seamlessly.
              </p>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-medium text-white hover:bg-brand-dark cursor-pointer"
              >
                <PlusIcon className="h-4 w-4" />
                <span>Create Assignment</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {assignments.map((a) => {
                const count = a.assignment_submissions?.length || 0
                const total = students.length
                const pct = total > 0 ? Math.round((count / total) * 100) : 0
                const isOpen = a.status === 'open'

                return (
                  <div
                    key={a.id}
                    onClick={() => setSelectedId(a.id)}
                    className="group flex flex-col justify-between rounded-2xl border border-line bg-white p-5 shadow-2xs hover:border-brand/40 transition-all cursor-pointer"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        {isOpen ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                            Kiosk Open
                          </span>
                        ) : (
                          <span className="rounded-full bg-mist px-2.5 py-0.5 text-[11px] font-medium text-ink/60">
                            Closed
                          </span>
                        )}

                        {isPrincipal && (
                          <button
                            type="button"
                            title="Delete assignment"
                            onClick={(e) => {
                              e.stopPropagation()
                              setDeleteTarget(a)
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-white text-ink/40 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div>
                        <h2 className="text-lg font-medium text-ink group-hover:text-brand transition-colors">
                          {a.title}
                        </h2>
                        {a.description && (
                          <p className="mt-1 text-xs text-ink/60 line-clamp-2">{a.description}</p>
                        )}
                        <p className="mt-1 text-[11px] text-ink/45">
                          {a.due_date ? `Due ${formatDate(a.due_date)}` : `Created ${formatDate(a.created_at?.slice(0, 10))}`}
                        </p>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs font-medium tabular-nums">
                          <span className="text-ink/70">{count} / {total} submitted</span>
                          <span className="text-brand">{pct}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-mist">
                          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between gap-2 border-t border-line/60 pt-3">
                      {isOpen ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onOpenKiosk(a)
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-dark cursor-pointer transition-colors"
                        >
                          <DoorOpenIcon className="h-3.5 w-3.5" />
                          <span>Open Kiosk</span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-ink/45">Submissions closed</span>
                      )}

                      <span className="inline-flex items-center gap-1 text-xs font-medium text-ink/70 group-hover:text-brand">
                        <span>View details</span>
                        <ChevronRightIcon className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* CREATE ASSIGNMENT MODAL */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateAssignment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-brand">
                <BookOpenIcon className="h-5 w-5" />
                <h3 className="text-lg font-medium text-ink">Create Assignment</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-mist text-ink/60 hover:text-ink cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-ink/80" htmlFor="assign-title">
                  Assignment Title *
                </label>
                <input
                  id="assign-title"
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Assignment 1"
                  className="mt-1 w-full rounded-lg border border-line px-3.5 py-2.5 text-sm font-medium focus:border-brand focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink/80" htmlFor="assign-desc">
                  Description / Notes <span className="font-normal text-ink/50">(optional)</span>
                </label>
                <textarea
                  id="assign-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Chapter 2 reflection questions"
                  className="mt-1 w-full rounded-lg border border-line px-3.5 py-2 text-sm font-medium focus:border-brand focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink/80" htmlFor="assign-due">
                  Due Date <span className="font-normal text-ink/50">(optional)</span>
                </label>
                <input
                  id="assign-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line px-3.5 py-2.5 text-sm font-medium focus:border-brand focus:outline-hidden"
                />
              </div>
            </div>

            {formError && <p className="text-xs font-medium text-rose-600">{formError}</p>}

            <div className="flex gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[42px] rounded-xl bg-brand py-2.5 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Creating…' : 'Create Assignment'}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex-1 min-h-[42px] rounded-xl border border-line bg-white py-2.5 text-sm font-medium text-ink hover:bg-mist cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE ASSIGNMENT MODAL (Principal only) */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 border border-line"
          >
            <div className="flex items-center gap-3 text-rose-600">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 border border-rose-200">
                <TrashIcon className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-medium text-ink">Delete Assignment</h3>
                <p className="text-xs text-ink/60">This action cannot be undone.</p>
              </div>
            </div>

            <p className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 text-xs text-rose-900">
              Are you sure you want to delete <strong>{deleteTarget.title}</strong> and all of its recorded submission entries?
            </p>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 min-h-[42px] rounded-lg border border-line bg-white py-2.5 text-sm font-medium text-ink hover:bg-mist cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => handleDeleteAssignment(deleteTarget)}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-600 py-2.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Deleting…' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNDO SUBMISSION CONFIRMATION MODAL */}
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
                <TrashIcon className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-medium text-ink">Undo Submission</h3>
                <p className="text-xs text-ink/60">Confirm before removing this submission record.</p>
              </div>
            </div>

            <p className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 text-xs text-rose-900">
              Are you sure you want to remove the submission record for{' '}
              <strong>{undoTarget.students?.full_name || 'this student'}</strong>? Any recorded score will also be removed.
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
                onClick={() => handleUndoSubmission(undoTarget)}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-600 py-2.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {undoing ? 'Removing…' : 'Yes, Undo Submission'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
