import { useEffect, useState } from 'react'
import { supabase, today } from './supabase'
import {
  UserPlusIcon,
  UsersIcon,
  SearchIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  PlusIcon,
  CalendarIcon,
  DoorOpenIcon,
  CheckCircleIcon,
  DashboardIcon,
  GraduationCapIcon,
  LayersIcon,
  BookOpenIcon,
  TrashIcon,
  WhatsAppIcon,
} from './Icons'
import GroupBadge from './GroupBadge'
import StudentAvatar from './StudentAvatar'
import {
  compressImageToWebP,
  invalidateCachedPhotoUrl,
  resolveStudentPhotoUrls,
} from './photoUtils'
import {
  getWhatsAppUrl,
  fetchWhatsAppTemplate,
  formatWhatsAppTemplate,
  saveWhatsAppTemplate,
  getMissedClassesText,
} from './whatsapp'

function formatLagosDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(`${dateStr}T12:00:00`)
  return d.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Lagos',
  })
}

function formatFullHeaderDate() {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  })
}

function getLagosGreeting() {
  const hour = parseInt(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Africa/Lagos',
    }).format(new Date()),
    10
  )
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

export default function Home({
  profile,
  currentTab = 'overview',
  onTabChange,
  onOpenDashboard,
  onOpenAttendance,
  onManageTeachers,
  onManageGroups,
  onSelectStudent,
  onSelectEvent,
  onCountsLoaded,
}) {
  const [events, setEvents] = useState([])
  const [students, setStudents] = useState([])
  const [photoUrlMap, setPhotoUrlMap] = useState(new Map())
  const [groups, setGroups] = useState([])
  const [teachers, setTeachers] = useState([])
  const [internalTab, setInternalTab] = useState(currentTab || 'overview')
  const activeTab = currentTab || internalTab

  function setTab(tab) {
    setInternalTab(tab)
    if (onTabChange) onTabChange(tab)
  }

  const [groupFilter, setGroupFilter] = useState('all') // 'all' | 'unassigned' | groupId
  const [studentSearch, setStudentSearch] = useState('')
  const [myStudentsSearch, setMyStudentsSearch] = useState('')
  const [showCreateEvent, setShowCreateEvent] = useState(false)
  const [showAddStudent, setShowAddStudent] = useState(false)
  const [newEventTitle, setNewEventTitle] = useState('')
  const [newEventDate, setNewEventDate] = useState(today())
  const [creatingEvent, setCreatingEvent] = useState(false)
  const [eventError, setEventError] = useState('')
  const [tableMissing, setTableMissing] = useState(false)
  const [attendanceTimeframe, setAttendanceTimeframe] = useState('this_week') // 'this_week' | 'today' | 'this_month' | 'latest'
  const [deleteStudentTarget, setDeleteStudentTarget] = useState(null)
  const [deletingStudent, setDeletingStudent] = useState(false)

  // Bulk photo upload state (Principal only)
  const [bulkUploadingPhotos, setBulkUploadingPhotos] = useState(false)
  const [bulkPhotoStatus, setBulkPhotoStatus] = useState(null) // { total, done, uploaded, skipped: string[], error?: string }
  const [showMoreMenu, setShowMoreMenu] = useState(false)

  // WhatsApp Message Template state (read by all, edited by Principal only)
  const [whatsAppTemplate, setWhatsAppTemplate] = useState('')
  const [showTemplateModal, setShowTemplateModal] = useState(false)
  const [templateDraft, setTemplateDraft] = useState('')
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [templateFeedback, setTemplateFeedback] = useState('')
  const [templateError, setTemplateError] = useState('')

  useEffect(() => {
    let mounted = true
    fetchWhatsAppTemplate().then((tpl) => {
      if (mounted) setWhatsAppTemplate(tpl)
    })
    return () => {
      mounted = false
    }
  }, [])

  async function handleSaveTemplate(e) {
    e.preventDefault()
    if (!isPrincipal) return
    setTemplateError('')
    setTemplateFeedback('')
    setSavingTemplate(true)

    const { data, error } = await saveWhatsAppTemplate(templateDraft, profile?.id)
    setSavingTemplate(false)

    if (error) {
      setTemplateError(
        error.code === 'PGRST205'
          ? 'Database table missing. Please run supabase/migrations/15_whatsapp_template.sql in Supabase SQL Editor.'
          : error.message || 'Could not save template.'
      )
    } else {
      setWhatsAppTemplate(data || '')
      setTemplateFeedback(
        data
          ? 'WhatsApp template saved! All WhatsApp buttons will now prefill this message.'
          : 'Template cleared. WhatsApp buttons will open an empty chat.'
      )
      setTimeout(() => {
        setTemplateFeedback('')
        setShowTemplateModal(false)
      }, 1400)
    }
  }

  async function handleBulkPhotoUpload(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return

    setBulkUploadingPhotos(true)
    setBulkPhotoStatus({ total: files.length, done: 0, uploaded: 0, skipped: [] })

    const norm = (str) =>
      String(str || '')
        .toLowerCase()
        .replace(/\.(jpg|jpeg|png|webp|heic)$/i, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

    let uploaded = 0
    const skipped = []

    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      const targetNorm = norm(file.name)
      const matches = students.filter((s) => norm(s.full_name) === targetNorm)

      if (matches.length !== 1) {
        skipped.push(file.name)
        setBulkPhotoStatus({ total: files.length, done: i + 1, uploaded, skipped: [...skipped] })
        continue
      }

      const student = matches[0]
      try {
        const webpBlob = await compressImageToWebP(file, 720, 0.9)
        const storagePath = `${student.id}/avatar.webp`

        const { error: upErr } = await supabase.storage
          .from('student-photos')
          .upload(storagePath, webpBlob, { contentType: 'image/webp', upsert: true })

        if (upErr) {
          skipped.push(`${file.name} (${upErr.message})`)
        } else {
          const { error: dbErr } = await supabase
            .from('students')
            .update({ photo_path: storagePath })
            .eq('id', student.id)

          if (dbErr) {
            skipped.push(`${file.name} (${dbErr.message})`)
          } else {
            invalidateCachedPhotoUrl(storagePath)
            uploaded++
          }
        }
      } catch {
        skipped.push(file.name)
      }

      setBulkPhotoStatus({ total: files.length, done: i + 1, uploaded, skipped: [...skipped] })
    }

    setBulkUploadingPhotos(false)
    loadStudents()
  }

  async function handleDeleteStudent(targetStudent) {
    if (!targetStudent) return
    setDeletingStudent(true)
    try {
      const { data, error } = await supabase
        .from('students')
        .delete()
        .eq('id', targetStudent.id)
        .select('id')

      if (error) {
        alert('Could not delete student: ' + error.message)
      } else if (!data || data.length === 0) {
        alert(
          'Student was not deleted in the database (permission blocked). Please ensure the Principal delete policy in supabase/migrations/05_production_security_hardening.sql has been applied in your Supabase SQL Editor.'
        )
      } else {
        setStudents((prev) => prev.filter((s) => s.id !== targetStudent.id))
        setDeleteStudentTarget(null)
      }
    } catch (err) {
      alert('Error deleting student: ' + err.message)
    } finally {
      setDeletingStudent(false)
    }
  }

  useEffect(() => {
    if (onCountsLoaded) {
      const pendingTeachersCount = teachers.filter((t) => !t.approved).length
      const assignedGroupIds = new Set(
        groups
          .filter(
            (g) =>
              g.lead_teacher_id === profile?.id ||
              (g.group_supervisors || []).some((sup) => sup.teacher_id === profile?.id)
          )
          .map((g) => g.id)
      )
      const myCount = students.filter(
        (s) => s.group_id && assignedGroupIds.has(s.group_id)
      ).length

      onCountsLoaded({
        students: students.length,
        groups: groups.length,
        pendingTeachers: pendingTeachersCount,
        myAssignedStudentsCount: myCount,
      })
    }
  }, [students, groups, teachers, profile?.id, onCountsLoaded])

  // Add student form state
  const [name, setName] = useState('')
  const [matricNo, setMatricNo] = useState('')
  const [phone, setPhone] = useState('')
  const [detail, setDetail] = useState('')
  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [addMsg, setAddMsg] = useState('')
  const [addError, setAddError] = useState('')
  const [savingStudent, setSavingStudent] = useState(false)

  async function loadEvents() {
    const { data, error } = await supabase
      .from('events')
      .select('id, title, event_date, status, created_by, opened_at, closed_at, attendance(id, created_at, student_id)')
      .order('event_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (error && error.code === 'PGRST205') {
      setTableMissing(true)
    } else if (data) {
      setTableMissing(false)
      setEvents(data)
    }
  }

  async function loadStudents() {
    const { data } = await supabase
      .from('students')
      .select('id, full_name, matric_no, phone, detail, photo_path, active, created_at, group_id, student_groups(id, name, color)')
      .eq('active', true)
      .order('full_name')

    if (data) {
      setStudents(data)
      const urls = await resolveStudentPhotoUrls(data.map((s) => s.photo_path))
      setPhotoUrlMap(urls)
    }
  }

  async function loadGroups() {
    const { data, error } = await supabase
      .from('student_groups')
      .select('id, name, color, lead_teacher_id, group_supervisors(id, teacher_id, supervisor_number, teacher:teacher_id(id, full_name))')
      .eq('active', true)
      .order('name')

    if (!error && data) {
      setGroups(data)
      return
    }

    // Fallback if group_supervisors table hasn't been created yet (migration 16)
    const { data: fallbackData } = await supabase
      .from('student_groups')
      .select('id, name, color, lead_teacher_id')
      .eq('active', true)
      .order('name')

    if (fallbackData) {
      setGroups(fallbackData)
    }
  }

  async function loadTeachers() {
    const { data } = await supabase
      .from('profiles')
      .select('id, full_name, email, role, approved')
      .order('full_name')

    if (data) {
      setTeachers(data)
    }
  }

  useEffect(() => {
    let mounted = true
    async function init() {
      await Promise.all([
        loadEvents(),
        loadStudents(),
        loadGroups(),
        loadTeachers(),
      ])
      if (!mounted) return
    }
    init()
    return () => {
      mounted = false
    }
  }, [])

  async function handleCreateEvent(e) {
    e.preventDefault()
    setEventError('')

    const title = newEventTitle.trim()
    if (!title) {
      setEventError('Event title is required.')
      return
    }

    setCreatingEvent(true)

    const { data, error } = await supabase
      .from('events')
      .insert({
        title,
        event_date: newEventDate,
        status: 'scheduled',
        created_by: profile.id,
      })
      .select()
      .single()

    setCreatingEvent(false)

    if (error) {
      if (error.code === 'PGRST205') {
        setEventError('Events table not found. Please run the database migration in Supabase SQL editor.')
      } else {
        setEventError('Could not create event. Please try again.')
      }
    } else {
      setNewEventTitle('')
      setNewEventDate(today())
      setShowCreateEvent(false)
      loadEvents()
      if (data) {
        onSelectEvent(data)
      }
    }
  }

  async function addStudent(e) {
    e.preventDefault()
    setAddError('')
    setAddMsg('')

    const cleanName = name.trim()
    const cleanMatric = matricNo.trim() || null
    const cleanPhone = phone.trim() || null
    const cleanDetail = detail.trim() || null

    if (!cleanName) {
      setAddError('Full name is required.')
      return
    }

    setSavingStudent(true)

    if (cleanMatric) {
      const { data: existing } = await supabase
        .from('students')
        .select('id, matric_no')
        .ilike('matric_no', cleanMatric)

      if (existing && existing.length > 0) {
        setAddError('A student with that matric number already exists.')
        setSavingStudent(false)
        return
      }
    }

    const { error } = await supabase.from('students').insert({
      full_name: cleanName,
      matric_no: cleanMatric,
      phone: cleanPhone,
      detail: cleanDetail,
      group_id: selectedGroupId || null,
      active: true,
    })

    setSavingStudent(false)

    if (error) {
      if (error.code === '23505' || error.message?.toLowerCase().includes('matric')) {
        setAddError('A student with that matric number already exists.')
      } else {
        setAddError('Could not add the student. Try again.')
      }
    } else {
      setAddMsg(`${cleanName} was added successfully.`)
      setName('')
      setMatricNo('')
      setPhone('')
      setDetail('')
      setSelectedGroupId('')
      loadStudents()
      loadGroups()
      setTimeout(() => {
        setAddMsg('')
        setShowAddStudent(false)
      }, 1500)
    }
  }

  const isPrincipal = profile?.role === 'principal'
  const first = (profile?.full_name || (isPrincipal ? 'Principal' : 'Teacher')).split(' ')[0]

  const todayStr = today()
  const todaysEvents = events.filter((e) => e.event_date === todayStr)
  const pastEvents = events.filter((e) => e.event_date < todayStr)
  const openRoomToday = todaysEvents.find((e) => e.status === 'open')
  const myAssignedGroups = groups.filter(
    (g) =>
      g.lead_teacher_id === profile?.id ||
      (g.group_supervisors || []).some((sup) => sup.teacher_id === profile?.id)
  )
  const myLeadGroup = myAssignedGroups[0] || null
  const myAssignedGroupIds = new Set(myAssignedGroups.map((g) => g.id))
  const myAssignedStudents = students.filter(
    (s) => s.group_id && myAssignedGroupIds.has(s.group_id)
  )

  const eligibleEvents = events.filter(
    (e) => e.status !== 'scheduled' || (e.attendance && e.attendance.length > 0)
  )

  function getStudentScore(studentId) {
    const total = eligibleEvents.length
    if (total === 0) return { attended: 0, total: 0, pct: 0 }
    const attended = eligibleEvents.filter((e) =>
      e.attendance?.some((a) => a.student_id === studentId)
    ).length
    return {
      attended,
      total,
      pct: Math.round((attended / total) * 100),
    }
  }

  const filteredMyAssignedStudents = myAssignedStudents.filter((s) => {
    if (!myStudentsSearch.trim()) return true
    const q = myStudentsSearch.trim().toLowerCase()
    return (
      s.full_name?.toLowerCase().includes(q) ||
      s.matric_no?.toLowerCase().includes(q) ||
      s.detail?.toLowerCase().includes(q)
    )
  })

  const unassignedStudentsCount = students.filter((s) => !s.group_id).length
  const approvedTeachersCount = teachers.filter((t) => t.approved).length
  const pendingTeachersCount = teachers.filter((t) => !t.approved).length

  // Attendance rate calculations for the Donut Chart (Present vs Absent only)
  function computeOverviewMetrics() {
    const totalStudents = students.length

    // If no students registered in the system
    if (totalStudents === 0) {
      return {
        presentCount: 0,
        absentCount: 0,
        presentPct: 0,
        absentPct: 0,
      }
    }

    // Determine target events based on timeframe
    let targetEvents
    if (attendanceTimeframe === 'today') {
      targetEvents = todaysEvents
    } else if (attendanceTimeframe === 'this_week') {
      const now = new Date()
      const dayOfWeek = now.getDay() || 7 // 1 is Monday, 7 is Sunday
      const monday = new Date(now)
      monday.setDate(now.getDate() - dayOfWeek + 1)
      const mondayStr = monday.toISOString().split('T')[0]
      targetEvents = events.filter((e) => e.event_date >= mondayStr && e.event_date <= todayStr)
      // Fallback: if no sessions occurred this week yet, use the most recent event with attendance or latest event
      if (targetEvents.length === 0 && events.length > 0) {
        const withAtt = events.find((e) => (e.attendance?.length || 0) > 0)
        targetEvents = [withAtt || events[0]]
      }
    } else if (attendanceTimeframe === 'this_month') {
      const monthPrefix = todayStr.slice(0, 7) // YYYY-MM
      targetEvents = events.filter((e) => e.event_date.startsWith(monthPrefix))
      if (targetEvents.length === 0 && events.length > 0) {
        const withAtt = events.find((e) => (e.attendance?.length || 0) > 0)
        targetEvents = [withAtt || events[0]]
      }
    } else {
      // 'latest'
      const withAtt = events.find((e) => (e.attendance?.length || 0) > 0)
      targetEvents = [withAtt || events[0] || null].filter(Boolean)
    }

    if (!targetEvents || targetEvents.length === 0) {
      return {
        presentCount: 0,
        absentCount: totalStudents,
        presentPct: 0,
        absentPct: 100,
      }
    }

    // Collect unique student IDs marked present across target event(s)
    const presentStudentIds = new Set()
    targetEvents.forEach((evt) => {
      ;(evt.attendance || []).forEach((rec) => {
        if (rec.student_id) {
          presentStudentIds.add(rec.student_id)
        }
      })
    })

    const presentCount = Math.min(totalStudents, presentStudentIds.size)
    const absentCount = Math.max(0, totalStudents - presentCount)
    const presentPct = Math.round((presentCount / totalStudents) * 100)
    const absentPct = Math.max(0, 100 - presentPct)

    return {
      presentCount,
      absentCount,
      presentPct,
      absentPct,
    }
  }

  const overviewMetrics = computeOverviewMetrics()

  // Filtered students for student directory tab
  const searchTerm = studentSearch.trim().toLowerCase()
  const filteredStudents = students.filter((s) => {
    if (groupFilter === 'unassigned') {
      if (s.group_id) return false
    } else if (groupFilter === 'missing-matric') {
      if (s.matric_no && s.matric_no.trim() !== '') return false
    } else if (groupFilter !== 'all') {
      if (s.group_id !== groupFilter) return false
    }

    if (!searchTerm) return true
    const nameMatch = s.full_name?.toLowerCase().includes(searchTerm)
    const matricMatch = s.matric_no?.toLowerCase().includes(searchTerm)
    const phoneMatch = s.phone?.toLowerCase().includes(searchTerm)
    const detailMatch = s.detail?.toLowerCase().includes(searchTerm)
    const groupNameMatch = s.student_groups?.name?.toLowerCase().includes(searchTerm)
    return nameMatch || matricMatch || phoneMatch || detailMatch || groupNameMatch
  })

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto w-full space-y-6">
      {/* Database Setup Banner (if events table missing) */}
      {tableMissing && (
        <div className="rounded-xl border border-sun bg-sun/15 p-4 text-xs font-medium text-ink">
          <p className="text-sm font-medium">Database setup required:</p>
          <p className="mt-1 text-ink/80">
            The events table is missing. Run the SQL migrations in your Supabase SQL editor to continue.
          </p>
        </div>
      )}

      {/* Tab Switcher (< 1024px) right under the top bar */}
      <div className="flex rounded-lg border border-line bg-white p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setTab('overview')}
          className={`flex flex-1 min-h-[44px] items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-medium transition-all cursor-pointer ${
            activeTab === 'overview'
              ? 'bg-brand text-white shadow-xs'
              : 'text-ink/65 hover:text-ink'
          }`}
        >
          <DashboardIcon className="h-4 w-4" />
          <span>Dashboard</span>
        </button>

        {/* Assigned Group (Between Dashboard and Students for Teachers) */}
        {!isPrincipal && (
          <button
            type="button"
            onClick={() => setTab('assigned-group')}
            className={`flex flex-1 min-h-[44px] items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-medium transition-all cursor-pointer ${
              activeTab === 'assigned-group'
                ? 'bg-brand text-white shadow-xs'
                : 'text-ink/65 hover:text-ink'
            }`}
          >
            <LayersIcon className="h-4 w-4" />
            <span>My Group</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setTab('students')}
          className={`flex flex-1 min-h-[44px] items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-medium transition-all cursor-pointer ${
            activeTab === 'students'
              ? 'bg-brand text-white shadow-xs'
              : 'text-ink/65 hover:text-ink'
          }`}
        >
          <UsersIcon className="h-4 w-4" />
          <span>Students</span>
        </button>
      </div>

      {/* ============================================================ */}
      {/* VIEW: OVERVIEW (Default Dashboard)                           */}
      {/* ============================================================ */}
      {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Clean Greeting Section (no decorative background) */}
              <section className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-semibold text-ink sm:text-2xl">
                      {getLagosGreeting()}, {first}
                    </h1>
                    <span className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">
                      {isPrincipal ? 'Principal' : 'Teacher'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink/60">
                    {formatFullHeaderDate()}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowCreateEvent(true)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-brand-dark transition-colors cursor-pointer"
                  >
                    <PlusIcon className="h-4 w-4" />
                    <span>Create event</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddError('')
                      setAddMsg('')
                      setShowAddStudent(true)
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line bg-white px-4 py-2 text-xs sm:text-sm font-medium text-ink hover:bg-mist transition-colors cursor-pointer"
                  >
                    <UserPlusIcon className="h-4 w-4 text-ink/65" />
                    <span>Add student</span>
                  </button>
                </div>
              </section>

              {/* Compact 4 KPI Summary Cards */}
              <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {isPrincipal ? (
                  <>
                    {/* 1. Total Students */}
                    <button
                      type="button"
                      onClick={() => setTab('students')}
                      className="flex flex-col justify-between text-left rounded-xl border border-line bg-white p-4 sm:p-5 shadow-2xs hover:border-brand/40 transition-colors cursor-pointer"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand shadow-2xs">
                          <UsersIcon className="h-5 w-5" />
                        </span>
                        <span className="text-xs font-medium text-ink/50">Students</span>
                      </div>
                      <div className="mt-4">
                        <p className="text-2xl font-medium tabular-nums tracking-tight text-ink sm:text-3xl">
                          {students.length}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-emerald-700 truncate">
                          Active roster
                        </p>
                      </div>
                    </button>

                    {/* 2. Student Groups (with highlighted clickable unassigned count) */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={onManageGroups}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onManageGroups?.()
                        }
                      }}
                      className="flex flex-col justify-between rounded-xl border border-line bg-white p-4 sm:p-5 shadow-2xs hover:border-brand/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand shadow-2xs">
                          <LayersIcon className="h-5 w-5" />
                        </span>
                        <span className="text-xs font-medium text-ink/50">Groups</span>
                      </div>
                      <div className="mt-4">
                        <p className="text-2xl font-medium tabular-nums tracking-tight text-ink sm:text-3xl">
                          {groups.length}
                        </p>
                        {unassignedStudentsCount > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setGroupFilter('unassigned')
                              setTab('students')
                            }}
                            className="mt-0.5 inline-flex min-h-[28px] items-center rounded-md bg-amber-100 px-2 py-0.5 text-xs font-medium tabular-nums text-amber-800 hover:bg-amber-200 cursor-pointer"
                          >
                            {unassignedStudentsCount} unassigned →
                          </button>
                        ) : (
                          <p className="mt-0.5 text-xs font-medium text-emerald-700 truncate">
                            All assigned
                          </p>
                        )}
                      </div>
                    </div>

                    {/* 3. Teachers */}
                    <button
                      type="button"
                      onClick={onManageTeachers}
                      className="flex flex-col justify-between text-left rounded-xl border border-line bg-white p-4 sm:p-5 shadow-2xs hover:border-brand/40 transition-colors cursor-pointer"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand shadow-2xs">
                          <GraduationCapIcon className="h-5 w-5" />
                        </span>
                        <span className="text-xs font-medium text-ink/50">Teachers</span>
                      </div>
                      <div className="mt-4">
                        <p className="text-2xl font-medium tabular-nums tracking-tight text-ink sm:text-3xl">
                          {approvedTeachersCount || 1}
                        </p>
                        <p
                          className={`mt-0.5 text-xs font-medium tabular-nums truncate ${
                            pendingTeachersCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {pendingTeachersCount > 0
                            ? `${pendingTeachersCount} pending approval`
                            : 'All approved'}
                        </p>
                      </div>
                    </button>
                  </>
                ) : (
                  <>
                    {/* Teacher Card 1: My Assigned Students */}
                    <div
                      onClick={() => setTab('assigned-group')}
                      className="flex flex-col justify-between rounded-xl border border-line bg-white p-4 sm:p-5 shadow-2xs hover:border-brand/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand shadow-2xs">
                          <UsersIcon className="h-5 w-5" />
                        </span>
                        <span className="text-xs font-medium text-ink/50">My Students</span>
                      </div>
                      <div className="mt-4">
                        <p className="text-2xl font-medium tabular-nums tracking-tight text-ink sm:text-3xl">
                          {myAssignedStudents.length}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-emerald-700 truncate">
                          {myLeadGroup ? `Assigned to ${myLeadGroup.name}` : 'No group assigned'}
                        </p>
                      </div>
                    </div>

                    {/* Teacher Card 2: My Assigned Group */}
                    <div
                      onClick={() => setTab('assigned-group')}
                      className="flex flex-col justify-between rounded-xl border border-line bg-white p-4 sm:p-5 shadow-2xs hover:border-brand/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="flex h-10 w-10 items-center justify-center rounded-xl shadow-2xs text-white"
                          style={{ backgroundColor: myLeadGroup?.color || '#0b5d5b' }}
                        >
                          <LayersIcon className="h-5 w-5" />
                        </span>
                        <span className="text-xs font-medium text-ink/50">My Group</span>
                      </div>
                      <div className="mt-4">
                        <p className="text-xl font-medium tracking-tight text-ink sm:text-2xl truncate">
                          {myLeadGroup ? myLeadGroup.name : 'None'}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-ink/60 truncate">
                          {myLeadGroup ? 'You are Group Head' : 'Not assigned'}
                        </p>
                      </div>
                    </div>

                    {/* Teacher Card 3: School Total */}
                    <div
                      onClick={() => {
                        setTab('students')
                        setGroupFilter('all')
                      }}
                      className="flex flex-col justify-between rounded-xl border border-line bg-white p-4 sm:p-5 shadow-2xs hover:border-brand/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand shadow-2xs">
                          <GraduationCapIcon className="h-5 w-5" />
                        </span>
                        <span className="text-xs font-medium text-ink/50">School Total</span>
                      </div>
                      <div className="mt-4">
                        <p className="text-2xl font-medium tabular-nums tracking-tight text-ink sm:text-3xl">
                          {students.length}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-emerald-700 truncate">
                          Active students list
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {/* 4. Today's Sessions (Shared) */}
                <div
                  onClick={onOpenAttendance || onOpenDashboard}
                  className="flex flex-col justify-between rounded-xl border border-line bg-white p-4 sm:p-5 shadow-2xs hover:border-brand/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand shadow-2xs">
                      <CalendarIcon className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-medium text-ink/50">Sessions</span>
                  </div>
                  <div className="mt-4">
                    <p className="text-2xl font-medium tabular-nums tracking-tight text-ink sm:text-3xl">
                      {todaysEvents.length}
                    </p>
                    <p
                      className={`mt-0.5 text-xs font-medium truncate ${
                        openRoomToday ? 'text-emerald-700' : 'text-ink/60'
                      }`}
                    >
                      {openRoomToday ? '● 1 session live' : 'No rooms open'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Middle Row: Today's Sessions & Attendance Overview Donut Chart */}
              <div className="grid gap-6 lg:grid-cols-12">
                {/* LEFT: Today's Sessions (7 cols on Desktop) */}
                <section className="rounded-xl border border-line bg-white p-5 shadow-2xs lg:col-span-7 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between border-b border-line pb-3.5">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-medium text-ink">Today&apos;s Sessions</h3>
                        <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-medium tabular-nums text-ink/70">
                          {todaysEvents.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCreateEvent(true)}
                        className="inline-flex min-h-[44px] items-center px-2 text-xs font-medium text-brand hover:underline cursor-pointer"
                      >
                        + New session
                      </button>
                    </div>

                    {/* Today's Events Rows */}
                    {todaysEvents.length === 0 ? (
                      <div className="py-8 text-center space-y-2">
                        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-mist text-ink/40">
                          <BookOpenIcon className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-medium text-ink/70">
                          No sessions scheduled for today.
                        </p>
                        <p className="text-[11px] text-ink/50">
                          Create one to start taking attendance.
                        </p>
                      </div>
                    ) : (
                      <div className="mt-3 divide-y divide-line/70">
                        {todaysEvents.map((evt) => {
                          const count = evt.attendance?.length || 0
                          const isLive = evt.status === 'open'

                          return (
                            <button
                              key={evt.id}
                              type="button"
                              onClick={() => onSelectEvent(evt)}
                              className="group flex w-full text-left cursor-pointer items-center justify-between gap-3 py-3 transition-colors hover:bg-mist/40 px-2 rounded-xl"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                                  <BookOpenIcon className="h-5 w-5" />
                                </span>
                                <div className="min-w-0">
                                  <p className="font-medium text-ink text-sm truncate group-hover:text-brand">
                                    {evt.title}
                                  </p>
                                  <p className="text-[11px] text-ink/60 truncate">
                                    <span className="font-medium text-brand">{count}</span> marked present · Lagos Time
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {isLive ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Ongoing
                                  </span>
                                ) : evt.status === 'closed' ? (
                                  <span className="rounded-full bg-mist px-2.5 py-0.5 text-[11px] font-medium text-ink/50">
                                    Closed
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-mist px-2.5 py-0.5 text-[11px] font-medium text-ink/65">
                                    Upcoming
                                  </span>
                                )}
                                <ChevronRightIcon className="h-4 w-4 text-ink/30 group-hover:text-brand" />
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {openRoomToday && (
                    <div className="mt-4 pt-3 border-t border-line/60 flex items-center justify-between bg-emerald-50/60 p-3 rounded-xl border border-emerald-200">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
                        <p className="text-xs font-medium text-emerald-900">
                          {openRoomToday.title} is currently open for attendance
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectEvent(openRoomToday)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 transition-colors"
                      >
                        <DoorOpenIcon className="h-3.5 w-3.5" />
                        <span>Open kiosk</span>
                      </button>
                    </div>
                  )}
                </section>

                {/* RIGHT: Attendance Overview Card (5 cols on Desktop) */}
                <section className="rounded-xl border border-line bg-white p-5 shadow-2xs lg:col-span-5 flex flex-col justify-between">
                  <div>
                    {/* Card Header: Title + Dropdown */}
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-base sm:text-lg font-medium text-ink">
                        Attendance Overview
                      </h3>
                      <div className="relative">
                        <select
                          value={attendanceTimeframe}
                          onChange={(e) => setAttendanceTimeframe(e.target.value)}
                          className="appearance-none rounded-xl border border-line/80 bg-white pl-3.5 pr-8 py-1.5 text-xs font-medium text-ink/75 shadow-2xs hover:border-brand/40 focus:border-brand cursor-pointer"
                        >
                          <option value="this_week">This Week</option>
                          <option value="today">Today</option>
                          <option value="this_month">This Month</option>
                          <option value="latest">Latest Session</option>
                        </select>
                        <ChevronDownIcon className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink/40" />
                      </div>
                    </div>

                    {/* Donut Chart & Legend Composition */}
                    <div className="flex items-center justify-between gap-4 sm:gap-6 py-2">
                      {/* Left: SVG Donut Ring (Present Green & Absent Coral) */}
                      <div className="relative flex items-center justify-center shrink-0">
                        <svg viewBox="0 0 100 100" className="h-32 w-32 -rotate-90 transform">
                          {/* Background Track (Coral Red #f87171 if students exist, else Light Grey #f1f5f9) */}
                          <circle
                            cx="50"
                            cy="50"
                            r="38"
                            stroke={overviewMetrics.absentCount > 0 ? '#f87171' : '#f1f5f9'}
                            strokeWidth="11"
                            fill="transparent"
                          />
                          {/* Present Segment (Emerald Green #10b981) */}
                          {overviewMetrics.presentPct > 0 && (
                            <circle
                              cx="50"
                              cy="50"
                              r="38"
                              stroke="#10b981"
                              strokeWidth="11"
                              fill="transparent"
                              strokeDasharray={`${(overviewMetrics.presentPct / 100) * 238.761} 238.761`}
                              strokeDashoffset="0"
                            />
                          )}
                        </svg>
                        {/* Center Metric Text */}
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                          <span className="text-2xl font-medium text-ink leading-tight">
                            {overviewMetrics.presentPct}%
                          </span>
                          <span className="text-xs font-medium text-slate-400">
                            Attendance
                          </span>
                        </div>
                      </div>

                      {/* Right: Legend Breakdown List (Present & Absent only) */}
                      <div className="flex-1 space-y-4 pl-2 sm:pl-4">
                        {/* Present Row */}
                        <div className="flex items-center justify-between text-xs sm:text-sm">
                          <div className="flex items-center gap-2.5">
                            <span className="h-2.5 w-2.5 rounded-full bg-[#10b981] shrink-0" />
                            <span className="font-medium text-ink">Present</span>
                          </div>
                          <div className="flex items-center gap-3 sm:gap-4 text-right">
                            <span className="font-medium text-ink min-w-[20px]">{overviewMetrics.presentCount}</span>
                            <span className="font-normal text-slate-400 min-w-[32px]">{overviewMetrics.presentPct}%</span>
                          </div>
                        </div>

                        {/* Absent Row */}
                        <div className="flex items-center justify-between text-xs sm:text-sm">
                          <div className="flex items-center gap-2.5">
                            <span className="h-2.5 w-2.5 rounded-full bg-[#f87171] shrink-0" />
                            <span className="font-medium text-ink">Absent</span>
                          </div>
                          <div className="flex items-center gap-3 sm:gap-4 text-right">
                            <span className="font-medium text-ink min-w-[20px]">{overviewMetrics.absentCount}</span>
                            <span className="font-normal text-slate-400 min-w-[32px]">{overviewMetrics.absentPct}%</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              {/* TEACHER-ONLY SECTION: My Assigned Group & Students */}
              {!isPrincipal && (
                <section className="rounded-2xl border border-line bg-white p-5 sm:p-6 shadow-2xs space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-2xs"
                        style={{ backgroundColor: myLeadGroup?.color || '#0b5d5b' }}
                      >
                        <UsersIcon className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base sm:text-lg font-medium text-ink">
                            My Assigned Group & Students
                          </h3>
                          {myLeadGroup && (
                            <GroupBadge group={myLeadGroup} size="sm" />
                          )}
                        </div>
                        <p className="text-xs text-ink/65 mt-0.5">
                          {myLeadGroup
                            ? `You are assigned as the lead teacher of ${myLeadGroup.name}. Here are the students under your supervision.`
                            : 'You have not been assigned to a student group yet. Contact the principal to be assigned.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {myLeadGroup && (
                        <button
                          type="button"
                          onClick={() => {
                            setTab('students')
                            setGroupFilter(myLeadGroup.id)
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-mist/50 px-3 py-1.5 text-xs font-medium text-ink hover:bg-mist transition-colors cursor-pointer"
                        >
                          <span>Full student directory</span>
                          <ChevronRightIcon className="h-3.5 w-3.5 text-ink/60" />
                        </button>
                      )}
                    </div>
                  </div>

                  {myLeadGroup ? (
                    myAssignedStudents.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-line bg-mist/30 p-8 text-center">
                        <p className="text-sm font-medium text-ink">
                          No students placed in {myLeadGroup.name} yet
                        </p>
                        <p className="mt-1 text-xs text-ink/50 max-w-md mx-auto">
                          The principal can place students into your group from Group Management or the Student Directory. Once students are added, they will appear here.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {/* Search in assigned students */}
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="relative flex-1 max-w-sm">
                            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                              <SearchIcon className="h-3.5 w-3.5 text-ink/40" />
                            </div>
                            <input
                              type="text"
                              value={myStudentsSearch}
                              onChange={(e) => setMyStudentsSearch(e.target.value)}
                              placeholder={`Search ${myAssignedStudents.length} assigned students…`}
                              className="w-full rounded-lg border border-line bg-white py-1.5 pl-8 pr-3 text-xs font-medium text-ink placeholder:text-ink/40 focus:border-brand focus:outline-hidden"
                            />
                            {myStudentsSearch && (
                              <button
                                type="button"
                                onClick={() => setMyStudentsSearch('')}
                                className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-xs font-medium text-ink/40 hover:text-ink cursor-pointer"
                              >
                                ✕
                              </button>
                            )}
                          </div>

                          <span className="text-xs font-medium tabular-nums text-ink/55">
                            Showing {filteredMyAssignedStudents.length} of {myAssignedStudents.length} students
                          </span>
                        </div>

                        {/* Roster table */}
                        <div className="overflow-hidden rounded-xl border border-line bg-white shadow-2xs">
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                              <thead className="border-b border-line bg-mist/60 text-xs font-medium text-ink/60">
                                <tr>
                                  <th className="px-4 py-3">Student Name</th>
                                  <th className="px-4 py-3">Matric No.</th>
                                  <th className="px-4 py-3">Detail</th>
                                  <th className="px-4 py-3">Group</th>
                                  <th className="px-4 py-3 text-right">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-line">
                                {filteredMyAssignedStudents.length === 0 ? (
                                  <tr>
                                    <td colSpan={5} className="p-6 text-center text-xs text-ink/50">
                                      No students match your search.
                                    </td>
                                  </tr>
                                ) : (
                                  filteredMyAssignedStudents.map((s) => (
                                    <tr
                                      key={s.id}
                                      onClick={() => onSelectStudent && onSelectStudent(s)}
                                      className="transition-colors hover:bg-mist/40 cursor-pointer"
                                    >
                                      <td className="px-4 py-3 font-medium text-ink">
                                        <div className="flex items-center gap-2.5">
                                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-xs font-medium text-brand shrink-0">
                                            {s.full_name ? s.full_name.charAt(0).toUpperCase() : '?'}
                                          </span>
                                          <span>{s.full_name}</span>
                                        </div>
                                      </td>
                                      <td className="px-4 py-3 text-xs font-medium tabular-nums text-brand">
                                        {s.matric_no || <span className="italic font-normal text-ink/40">No matric</span>}
                                      </td>
                                      <td className="px-4 py-3 text-xs text-ink/65">
                                        {s.detail || '-'}
                                      </td>
                                      <td className="px-4 py-3">
                                        <GroupBadge group={myLeadGroup} size="xs" />
                                      </td>
                                      <td className="px-4 py-3 text-right">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            if (onSelectStudent) onSelectStudent(s)
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg bg-mist/80 px-2.5 py-1 text-xs font-medium text-ink hover:bg-line/40 transition-colors cursor-pointer"
                                        >
                                          <span>View history</span>
                                          <ChevronRightIcon className="h-3 w-3 text-ink/60" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="rounded-xl border border-dashed border-line bg-mist/30 p-8 text-center space-y-2">
                      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-mist text-ink/40">
                        <LayersIcon className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-medium text-ink">No group assigned yet</p>
                      <p className="text-xs text-ink/50 max-w-md mx-auto">
                        The principal has not assigned you as head of a student group yet. Once assigned, your group roster and student records will appear right here.
                      </p>
                    </div>
                  )}
                </section>
              )}

              {/* Bottom Row: Recent Events & Quick Actions */}
              <div className="grid gap-6 lg:grid-cols-12">
                {/* LEFT: Recent Events (7 cols on Desktop) */}
                <section className="rounded-xl border border-line bg-white p-5 shadow-2xs lg:col-span-7">
                  <div className="flex items-center justify-between border-b border-line pb-3.5">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-medium text-ink">Recent Events</h3>
                      <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-medium text-ink/70">
                        {pastEvents.length}
                      </span>
                    </div>
                    {pastEvents.length > 0 && (
                      <button
                        type="button"
                        onClick={onOpenAttendance || onOpenDashboard}
                        className="text-xs font-medium text-brand hover:underline cursor-pointer"
                      >
                        View all →
                      </button>
                    )}
                  </div>

                  {pastEvents.length === 0 ? (
                    <p className="py-6 text-center text-xs text-ink/50">
                      No previous sessions recorded yet.
                    </p>
                  ) : (
                    <div className="mt-2 divide-y divide-line/60">
                      {pastEvents.slice(0, 4).map((evt) => {
                        const count = evt.attendance?.length || 0

                        return (
                          <div
                            key={evt.id}
                            onClick={() => onSelectEvent(evt)}
                            className="group flex cursor-pointer items-center justify-between gap-3 py-3 transition-colors hover:bg-mist/40 px-2 rounded-xl"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                                <CalendarIcon className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="font-medium text-ink text-sm truncate group-hover:text-brand">
                                  {evt.title}
                                </p>
                                <p className="text-[11px] text-ink/60">
                                  {formatLagosDate(evt.event_date)} · {count} student{count === 1 ? '' : 's'}
                                </p>
                              </div>
                            </div>

                            <span className="rounded-full bg-emerald-50 border border-emerald-200/60 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 shrink-0">
                              Completed
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>

                {/* RIGHT: Quick Actions (5 cols on Desktop) */}
                <section className="rounded-xl border border-line bg-white p-5 shadow-2xs lg:col-span-5 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-medium text-ink border-b border-line pb-3.5">
                      Quick Actions
                    </h3>

                    {isPrincipal ? (
                      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {/* Action 1: Add Student */}
                        <button
                          type="button"
                          onClick={() => {
                            setAddError('')
                            setAddMsg('')
                            setShowAddStudent(true)
                          }}
                          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-mist/30 p-3 text-center transition-all hover:bg-mist hover:border-brand/30 cursor-pointer group active:scale-95"
                        >
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                            <UserPlusIcon className="h-5 w-5" />
                          </span>
                          <span className="text-[11px] font-medium text-ink leading-tight">
                            Add Student
                          </span>
                        </button>

                        {/* Action 2: Approve Teacher */}
                        <button
                          type="button"
                          onClick={onManageTeachers}
                          className="relative flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-mist/30 p-3 text-center transition-all hover:bg-mist hover:border-brand/30 cursor-pointer group active:scale-95"
                        >
                          {pendingTeachersCount > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[10px] font-medium text-white shadow-xs">
                              {pendingTeachersCount}
                            </span>
                          )}
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                            <GraduationCapIcon className="h-5 w-5" />
                          </span>
                          <span className="text-[11px] font-medium text-ink leading-tight">
                            Approve Teacher
                          </span>
                        </button>

                        {/* Action 3: Manage Groups */}
                        <button
                          type="button"
                          onClick={onManageGroups}
                          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-mist/30 p-3 text-center transition-all hover:bg-mist hover:border-brand/30 cursor-pointer group active:scale-95"
                        >
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                            <LayersIcon className="h-5 w-5" />
                          </span>
                          <span className="text-[11px] font-medium text-ink leading-tight">
                            Manage Groups
                          </span>
                        </button>

                        {/* Action 4: WhatsApp Template (Principal only) */}
                        <button
                          type="button"
                          onClick={() => {
                            setTemplateDraft(whatsAppTemplate)
                            setTemplateError('')
                            setTemplateFeedback('')
                            setShowTemplateModal(true)
                          }}
                          className="relative flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-mist/30 p-3 text-center transition-all hover:bg-mist hover:border-brand/30 cursor-pointer group active:scale-95"
                        >
                          {whatsAppTemplate && (
                            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-emerald-500" title="Template active" />
                          )}
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-600 group-hover:text-white">
                            <WhatsAppIcon className="h-5 w-5" />
                          </span>
                          <span className="text-[11px] font-medium text-ink leading-tight">
                            WhatsApp Msg
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {/* Teacher Action 1: Add Student */}
                        <button
                          type="button"
                          onClick={() => {
                            setAddError('')
                            setAddMsg('')
                            setShowAddStudent(true)
                          }}
                          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-mist/30 p-3 text-center transition-all hover:bg-mist hover:border-brand/30 cursor-pointer group active:scale-95"
                        >
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                            <UserPlusIcon className="h-5 w-5" />
                          </span>
                          <span className="text-[11px] font-medium text-ink leading-tight">
                            Add Student
                          </span>
                        </button>

                        {/* Teacher Action 2: Mark Attendance */}
                        <button
                          type="button"
                          onClick={onOpenAttendance || onOpenDashboard}
                          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-mist/30 p-3 text-center transition-all hover:bg-mist hover:border-brand/30 cursor-pointer group active:scale-95"
                        >
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                            <CalendarIcon className="h-5 w-5" />
                          </span>
                          <span className="text-[11px] font-medium text-ink leading-tight">
                            Mark Attendance
                          </span>
                        </button>

                        {/* Teacher Action 3: My Assigned Group */}
                        <button
                          type="button"
                          onClick={() => setTab('assigned-group')}
                          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-mist/30 p-3 text-center transition-all hover:bg-mist hover:border-brand/30 cursor-pointer group active:scale-95"
                        >
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                            <LayersIcon className="h-5 w-5" />
                          </span>
                          <span className="text-[11px] font-medium text-ink leading-tight">
                            Assigned Group ({myAssignedStudents.length})
                          </span>
                        </button>

                        {/* Teacher Action 4: Create / Manage Groups */}
                        <button
                          type="button"
                          onClick={onManageGroups}
                          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-mist/30 p-3 text-center transition-all hover:bg-mist hover:border-brand/30 cursor-pointer group active:scale-95"
                        >
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                            <PlusIcon className="h-5 w-5" />
                          </span>
                          <span className="text-[11px] font-medium text-ink leading-tight">
                            Student Groups
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="mt-4 text-[11px] text-ink/50 text-center">
                    Authorized actions for {profile?.full_name} ({isPrincipal ? 'Principal' : 'Teacher'})
                  </p>
                </section>
              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* VIEW: ASSIGNED GROUP & STUDENTS (Dedicated Teacher View)     */}
          {/* ============================================================ */}
          {activeTab === 'assigned-group' && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-line bg-white p-5 sm:p-7 shadow-2xs space-y-6">
                {/* Top row: Title + Group Badge + Action */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-2xs"
                      style={{ backgroundColor: myLeadGroup?.color || '#0b5d5b' }}
                    >
                      <LayersIcon className="h-6 w-6" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl sm:text-2xl font-medium text-ink">
                          {myLeadGroup ? myLeadGroup.name : 'Assigned Student Group'}
                        </h2>
                        {myLeadGroup && <GroupBadge group={myLeadGroup} size="sm" />}
                        <span className="rounded-full bg-brand/10 border border-brand/20 px-2.5 py-0.5 text-xs font-medium text-brand">
                          Lead Teacher: {profile?.full_name}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-ink/65 mt-0.5">
                        {myLeadGroup
                          ? `Roster of ${myAssignedStudents.length} students placed in your group for direct supervision.`
                          : 'You have not been assigned to a student group yet.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAddError('')
                        setAddMsg('')
                        if (myLeadGroup) setSelectedGroupId(myLeadGroup.id)
                        setShowAddStudent(true)
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-white shadow-2xs hover:bg-brand-dark transition-all cursor-pointer active:scale-95"
                    >
                      <PlusIcon className="h-4 w-4" />
                      <span>Add student to group</span>
                    </button>
                  </div>
                </div>

                {/* 3 Metric Summary Cards for the Group */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
                  <div className="rounded-xl border border-line bg-mist/30 p-4 shadow-2xs">
                    <span className="text-xs font-medium text-ink/50 uppercase tracking-wide">
                      Assigned Students
                    </span>
                    <p className="mt-1 text-2xl font-medium tabular-nums text-ink">
                      {myAssignedStudents.length}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-emerald-700">
                      Active in your group
                    </p>
                  </div>

                  <div className="rounded-xl border border-line bg-mist/30 p-4 shadow-2xs">
                    <span className="text-xs font-medium text-ink/50 uppercase tracking-wide">
                      School Attendance Total
                    </span>
                    <p className="mt-1 text-2xl font-medium tabular-nums text-ink">
                      {students.length}
                    </p>
                    <p className="mt-0.5 text-xs text-ink/60">
                      Registered school-wide
                    </p>
                  </div>

                  <div className="rounded-xl border border-line bg-mist/30 p-4 shadow-2xs">
                    <span className="text-xs font-medium text-ink/50 uppercase tracking-wide">
                      Sessions Held Today
                    </span>
                    <p className="mt-1 text-2xl font-medium tabular-nums text-ink">
                      {todaysEvents.length}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-brand">
                      {openRoomToday ? '● 1 session live' : 'All sessions closed'}
                    </p>
                  </div>
                </div>

                {/* Student Search & Roster */}
                {myLeadGroup ? (
                  myAssignedStudents.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-line bg-mist/30 p-10 text-center space-y-2">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-mist text-ink/40">
                        <UsersIcon className="h-6 w-6" />
                      </div>
                      <h3 className="text-base font-medium text-ink">
                        No students assigned to {myLeadGroup.name} yet
                      </h3>
                      <p className="text-xs text-ink/55 max-w-md mx-auto">
                        Students will appear here once placed into this group by the principal, or you can add a new student using the button above.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="relative flex-1 max-w-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                            <SearchIcon className="h-4 w-4 text-ink/40" />
                          </div>
                          <input
                            type="text"
                            value={myStudentsSearch}
                            onChange={(e) => setMyStudentsSearch(e.target.value)}
                            placeholder="Search student name, matric no, or details…"
                            className="w-full rounded-xl border border-line bg-white py-2 pl-9 pr-3 text-xs font-medium text-ink placeholder:text-ink/40 focus:border-brand focus:outline-hidden"
                          />
                          {myStudentsSearch && (
                            <button
                              type="button"
                              onClick={() => setMyStudentsSearch('')}
                              className="absolute inset-y-0 right-0 flex items-center pr-3 text-xs font-medium text-ink/40 hover:text-ink cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>

                        <span className="text-xs font-medium text-ink/55">
                          Showing {filteredMyAssignedStudents.length} of {myAssignedStudents.length} students
                        </span>
                      </div>

                      {/* Student Table */}
                      <div className="overflow-hidden rounded-xl border border-line bg-white shadow-2xs">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead className="border-b border-line bg-mist/60 text-xs font-medium text-ink/60">
                              <tr>
                                <th className="px-5 py-3.5">Student Name</th>
                                <th className="px-4 py-3.5">Attendance Score</th>
                                <th className="px-4 py-3.5">Matric Number</th>
                                <th className="px-4 py-3.5">Class / Detail</th>
                                <th className="px-4 py-3.5 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                              {filteredMyAssignedStudents.length === 0 ? (
                                <tr>
                                  <td colSpan={5} className="p-8 text-center text-xs text-ink/50">
                                    No students match your search query.
                                  </td>
                                </tr>
                              ) : (
                                filteredMyAssignedStudents.map((s) => {
                                  const score = getStudentScore(s.id)
                                  const barColor =
                                    score.pct >= 75
                                      ? 'bg-emerald-600'
                                      : score.pct >= 50
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500'
                                  const textColor =
                                    score.pct >= 75
                                      ? 'text-emerald-700'
                                      : score.pct >= 50
                                      ? 'text-amber-700'
                                      : 'text-rose-700'

                                  return (
                                  <tr
                                    key={s.id}
                                    onClick={() => onSelectStudent && onSelectStudent(s)}
                                    className="transition-colors hover:bg-mist/40 cursor-pointer"
                                  >
                                    <td className="px-5 py-3.5 font-medium text-ink">
                                      <div className="flex items-center gap-3">
                                        <StudentAvatar
                                          name={s.full_name}
                                          photoPath={s.photo_path}
                                          photoUrl={photoUrlMap.get(s.photo_path)}
                                          size="sm"
                                        />
                                        <span>{s.full_name}</span>
                                      </div>
                                    </td>
                                    <td className="px-4 py-3.5">
                                      {score.total === 0 ? (
                                        <span className="text-xs italic text-ink/40">No sessions yet</span>
                                      ) : (
                                        <div className="w-36 space-y-1">
                                          <div className="flex items-center justify-between text-xs font-medium tabular-nums">
                                            <span className="text-ink">
                                              {score.attended}/{score.total} {score.total === 1 ? 'class' : 'classes'}
                                            </span>
                                            <span className={textColor}>{score.pct}%</span>
                                          </div>
                                          <div className="h-2 w-full overflow-hidden rounded-full bg-mist">
                                            <div
                                              className={`h-full rounded-full transition-all ${barColor}`}
                                              style={{ width: `${score.pct}%` }}
                                            />
                                          </div>
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-4 py-3.5 text-xs font-medium tabular-nums text-brand">
                                      {s.matric_no || <span className="italic font-normal text-ink/40">No matric</span>}
                                    </td>
                                    <td className="px-4 py-3.5 text-xs text-ink/65">
                                      {s.detail || '-'}
                                    </td>
                                    <td className="px-4 py-3.5 text-right">
                                      <div className="inline-flex items-center justify-end gap-2">
                                        {getWhatsAppUrl(s.phone) && (
                                          <a
                                            href={getWhatsAppUrl(
                                              s.phone,
                                              formatWhatsAppTemplate(whatsAppTemplate, s.full_name, {
                                                missedClasses: getMissedClassesText(s.id, events),
                                              })
                                            )}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            title={`Message ${s.full_name} on WhatsApp`}
                                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 transition-colors"
                                          >
                                            <WhatsAppIcon className="h-3.5 w-3.5" />
                                            <span>WhatsApp</span>
                                          </a>
                                        )}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            if (onSelectStudent) onSelectStudent(s)
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg bg-mist/80 px-3 py-1.5 text-xs font-medium text-ink hover:bg-line/40 transition-colors cursor-pointer"
                                        >
                                          <span>View missed</span>
                                          <ChevronRightIcon className="h-3.5 w-3.5 text-ink/60" />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                  )
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="rounded-xl border border-dashed border-line bg-mist/30 p-10 text-center space-y-2">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-mist text-ink/40">
                      <LayersIcon className="h-6 w-6" />
                    </div>
                    <h3 className="text-base font-medium text-ink">No group assigned yet</h3>
                    <p className="text-xs text-ink/55 max-w-md mx-auto">
                      The principal has not assigned you as head of a student group yet. Once assigned, your group roster and student records will appear right here.
                    </p>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ============================================================ */}
          {/* VIEW: STUDENTS DIRECTORY (When Students Tab is active)       */}
          {/* ============================================================ */}
          {activeTab === 'students' && (
            <div className="space-y-4">
              {/* Clean Header & Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold text-ink sm:text-2xl">
                  Students <span className="text-sm font-medium tabular-nums text-ink/50">({students.length})</span>
                </h1>

                <div className="flex items-center gap-2">
                  {isPrincipal && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowMoreMenu((prev) => !prev)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink hover:bg-mist transition-colors cursor-pointer"
                      >
                        <span>More</span>
                        <ChevronDownIcon className="h-4 w-4 text-ink/60" />
                      </button>

                      {showMoreMenu && (
                        <div
                          onMouseLeave={() => setShowMoreMenu(false)}
                          className="absolute right-0 mt-1.5 w-52 rounded-xl border border-line bg-white p-1.5 shadow-lg z-30"
                        >
                          <label
                            htmlFor="bulk-photo-upload"
                            onClick={() => setShowMoreMenu(false)}
                            className={`flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-ink hover:bg-mist cursor-pointer ${
                              bulkUploadingPhotos ? 'opacity-50 pointer-events-none' : ''
                            }`}
                          >
                            <span>{bulkUploadingPhotos ? 'Uploading photos…' : 'Bulk upload photos'}</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreMenu(false)
                              setTemplateDraft(whatsAppTemplate)
                              setTemplateError('')
                              setTemplateFeedback('')
                              setShowTemplateModal(true)
                            }}
                            className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink hover:bg-mist cursor-pointer"
                          >
                            <span>WhatsApp template</span>
                          </button>
                        </div>
                      )}

                      <input
                        id="bulk-photo-upload"
                        type="file"
                        multiple
                        accept="image/*"
                        disabled={bulkUploadingPhotos}
                        onChange={handleBulkPhotoUpload}
                        className="hidden"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setAddError('')
                      setAddMsg('')
                      setShowAddStudent(true)
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-brand-dark transition-colors cursor-pointer"
                  >
                    <PlusIcon className="h-4 w-4" />
                    <span>Add student</span>
                  </button>
                </div>
              </div>

              {bulkPhotoStatus && (
                <div className="rounded-lg border border-brand/25 bg-brand/5 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2 font-medium text-ink">
                    <span>
                      {bulkUploadingPhotos
                        ? `Optimizing & uploading photos (${bulkPhotoStatus.done} / ${bulkPhotoStatus.total})…`
                        : `Bulk photo upload complete: ${bulkPhotoStatus.uploaded} uploaded`}
                    </span>
                    {!bulkUploadingPhotos && (
                      <button
                        type="button"
                        onClick={() => setBulkPhotoStatus(null)}
                        className="text-ink/50 hover:text-ink cursor-pointer"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                  {bulkPhotoStatus.skipped.length > 0 && (
                    <p className="mt-1 text-[11px] text-amber-800">
                      Skipped ({bulkPhotoStatus.skipped.length}): {bulkPhotoStatus.skipped.join(', ')}
                    </p>
                  )}
                </div>
              )}

              {/* Search & Scrollable Filter Toolbar */}
              <div className="space-y-2.5 border-b border-line pb-4">
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
                    <SearchIcon className="h-4 w-4 text-ink/40" />
                  </div>
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search name, matric number, or group…"
                    className="min-h-[44px] w-full rounded-lg border border-line bg-white py-2 pl-10 pr-10 text-sm font-medium text-ink placeholder:text-ink/40 focus:border-brand focus:outline-hidden"
                  />
                  {studentSearch && (
                    <button
                      type="button"
                      onClick={() => setStudentSearch('')}
                      aria-label="Clear search"
                      className="absolute inset-y-0 right-0 flex min-w-[44px] items-center justify-center text-xs font-medium text-ink/45 hover:text-ink cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Group & Missing Matric Filters (only selected filter highlighted) */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-none">
                  {[
                    { id: 'all', label: `All (${students.length})` },
                    ...(myLeadGroup
                      ? [
                          {
                            id: myLeadGroup.id,
                            label: `${myLeadGroup.name} (${students.filter((s) => s.group_id === myLeadGroup.id).length})`,
                          },
                        ]
                      : []),
                    ...groups
                      .filter((g) => !(myLeadGroup && g.id === myLeadGroup.id))
                      .map((g) => ({
                        id: g.id,
                        label: `${g.name} (${students.filter((s) => s.group_id === g.id).length})`,
                      })),
                    {
                      id: 'unassigned',
                      label: `Unassigned (${students.filter((s) => !s.group_id).length})`,
                    },
                    {
                      id: 'missing-matric',
                      label: `Missing matric number (${students.filter((s) => !s.matric_no || !s.matric_no.trim()).length})`,
                    },
                  ].map((f) => {
                    const isActive = groupFilter === f.id
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setGroupFilter(f.id)}
                        className={`inline-flex min-h-[44px] items-center rounded-lg px-3 py-1.5 text-xs font-medium tabular-nums transition-colors shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-brand text-white'
                            : 'bg-white border border-line text-ink/70 hover:bg-mist'
                        }`}
                      >
                        {f.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Students List / Table */}
              {students.length === 0 ? (
                <div className="py-10 text-center text-xs text-ink/60">
                  No students added yet.
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="py-10 text-center text-xs text-ink/60">
                  No students matching &ldquo;{studentSearch || groupFilter}&rdquo;.
                </div>
              ) : (
                <>
                  {/* MOBILE LIST (< 768px): Compact rows with initials/avatar, full wrapped name, group, and 44x44 WhatsApp icon */}
                  <div className="divide-y divide-line border-y border-line bg-white md:hidden">
                    {filteredStudents.map((s) => {
                      const waUrl = getWhatsAppUrl(
                        s.phone,
                        formatWhatsAppTemplate(whatsAppTemplate, s.full_name, {
                          missedClasses: getMissedClassesText(s.id, events),
                        })
                      )
                      return (
                        <div
                          key={s.id}
                          onClick={() => onSelectStudent?.(s)}
                          className="flex cursor-pointer items-center justify-between gap-3 py-3 px-1 transition-colors active:bg-mist/50"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <StudentAvatar
                              name={s.full_name}
                              photoPath={s.photo_path}
                              photoUrl={photoUrlMap.get(s.photo_path)}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="font-medium text-ink text-sm leading-snug break-words">
                                {s.full_name}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {s.student_groups && <GroupBadge group={s.student_groups} size="xs" />}
                                {s.matric_no && (
                                  <span className="text-xs font-medium tabular-nums text-brand">
                                    {s.matric_no}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Message ${s.full_name} on WhatsApp`}
                              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-50 transition-colors"
                            >
                              <WhatsAppIcon className="h-5 w-5" />
                            </a>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  {/* TABLET & DESKTOP TABLE (>= 768px): Name, Matric number, Group, WhatsApp */}
                  <div className="hidden md:block overflow-x-auto border border-line rounded-xl bg-white">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-line bg-mist/50 text-xs font-medium uppercase tracking-wider text-ink/60">
                        <tr>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Matric number</th>
                          <th className="px-4 py-3">Group</th>
                          <th className="px-4 py-3 text-right">WhatsApp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {filteredStudents.map((s) => {
                          const waUrl = getWhatsAppUrl(
                            s.phone,
                            formatWhatsAppTemplate(whatsAppTemplate, s.full_name, {
                              missedClasses: getMissedClassesText(s.id, events),
                            })
                          )
                          return (
                            <tr
                              key={s.id}
                              onClick={() => onSelectStudent?.(s)}
                              className="cursor-pointer transition-colors hover:bg-mist/40"
                            >
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  <StudentAvatar
                                    name={s.full_name}
                                    photoPath={s.photo_path}
                                    photoUrl={photoUrlMap.get(s.photo_path)}
                                    size="sm"
                                  />
                                  <span className="font-medium text-ink leading-snug break-words">
                                    {s.full_name}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs font-medium tabular-nums text-brand">
                                {s.matric_no || ''}
                              </td>
                              <td className="px-4 py-3">
                                {s.student_groups ? (
                                  <GroupBadge group={s.student_groups} size="xs" />
                                ) : (
                                  <span className="text-xs text-ink/40">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {waUrl ? (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex min-h-[44px] items-center justify-end gap-1.5 rounded-lg px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors"
                                  >
                                    <WhatsAppIcon className="h-4 w-4" />
                                    <span>{s.phone}</span>
                                  </a>
                                ) : (
                                  <span className="text-xs text-ink/35">—</span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

      {/* ============================================================== */}
      {/* MODALS: CREATE EVENT & ADD STUDENT                            */}
      {/* ============================================================== */}
      {showCreateEvent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs"
          onClick={() => setShowCreateEvent(false)}
        >
          <form
            onSubmit={handleCreateEvent}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl sm:p-7"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-brand">
                <CalendarIcon className="h-5 w-5" />
                <h3 className="text-xl font-medium text-ink">Create Event</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateEvent(false)}
                aria-label="Close modal"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-mist text-ink/65 hover:text-ink transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="mt-2 text-xs text-ink/65">
              Schedule a class session to open an attendance room for your students.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink/80" htmlFor="new-event-title">
                  Event title *
                </label>
                <input
                  id="new-event-title"
                  required
                  autoFocus
                  placeholder="e.g. Sunday class, Bible study"
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm font-medium focus:border-brand"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink/80" htmlFor="new-event-date">
                  Event date (Lagos date) *
                </label>
                <input
                  id="new-event-date"
                  type="date"
                  required
                  value={newEventDate}
                  onChange={(e) => setNewEventDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm font-medium focus:border-brand"
                />
              </div>
            </div>

            {eventError && (
              <p className="mt-3 text-xs font-medium text-red">{eventError}</p>
            )}

            <div className="mt-6 flex gap-3">
              <button
                type="submit"
                disabled={creatingEvent}
                className="flex-1 min-h-[44px] rounded-lg bg-brand py-2.5 text-sm font-medium text-white shadow-xs hover:bg-brand-dark transition-colors disabled:opacity-50 cursor-pointer"
              >
                {creatingEvent ? 'Creating…' : 'Create event'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateEvent(false)
                  setEventError('')
                }}
                className="flex-1 min-h-[44px] rounded-lg border border-line bg-white py-2.5 text-sm font-medium text-ink hover:bg-mist transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {showAddStudent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs"
          onClick={() => setShowAddStudent(false)}
        >
          <form
            onSubmit={addStudent}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl sm:p-7"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-brand">
                <UserPlusIcon className="h-5 w-5" />
                <h3 className="text-xl font-medium text-ink">Add a Student</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddStudent(false)}
                aria-label="Close modal"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-mist text-ink/65 hover:text-ink transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="mt-2 text-xs text-ink/65">
              Add a student to the unit roster. Matric numbers can be added later.
            </p>

            <div className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-ink/80" htmlFor="add-student-name">
                  Full name *
                </label>
                <input
                  id="add-student-name"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Samuel Ade"
                  className="mt-1 w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm font-medium focus:border-brand"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink/80" htmlFor="add-student-matric">
                  Matric number <span className="font-normal text-ink/50">(optional)</span>
                </label>
                <input
                  id="add-student-matric"
                  value={matricNo}
                  onChange={(e) => setMatricNo(e.target.value)}
                  placeholder="e.g. FFS-042"
                  className="mt-1 w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm font-medium focus:border-brand"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink/80" htmlFor="add-student-phone">
                  Phone / WhatsApp number <span className="font-normal text-ink/50">(optional)</span>
                </label>
                <input
                  id="add-student-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 08103569660"
                  className="mt-1 w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm font-medium focus:border-brand"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink/80" htmlFor="add-student-detail">
                  Detail <span className="font-normal text-ink/50">(optional)</span>
                </label>
                <input
                  id="add-student-detail"
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  placeholder="e.g. Senior class, Department"
                  className="mt-1 w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm font-medium focus:border-brand"
                />
              </div>

              {groups.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-ink/80" htmlFor="add-student-group">
                    Student Group <span className="font-normal text-ink/50">(optional)</span>
                  </label>
                  <select
                    id="add-student-group"
                    value={selectedGroupId}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm font-medium focus:border-brand"
                  >
                    <option value="">Leave unassigned</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {addError && <p className="mt-3 text-xs font-medium text-red">{addError}</p>}
            {addMsg && (
              <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-ok">
                <CheckCircleIcon className="h-4 w-4" /> {addMsg}
              </p>
            )}

            <div className="mt-6 flex gap-3">
              <button
                type="submit"
                disabled={savingStudent}
                className="flex-1 min-h-[44px] rounded-lg bg-brand py-2.5 text-sm font-medium text-white shadow-xs hover:bg-brand-dark transition-colors disabled:opacity-50 cursor-pointer"
              >
                {savingStudent ? 'Saving student…' : 'Save student'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddStudent(false)
                  setAddError('')
                  setAddMsg('')
                }}
                className="flex-1 min-h-[44px] rounded-lg border border-line bg-white py-2.5 text-sm font-medium text-ink hover:bg-mist transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================== */}
      {/* DELETE STUDENT CONFIRMATION MODAL (Principal only)             */}
      {/* ============================================================== */}
      {deleteStudentTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!deletingStudent) setDeleteStudentTarget(null)
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl sm:p-7 border border-line"
          >
            <div className="flex items-center gap-3 text-rose-600">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 border border-rose-200">
                <TrashIcon className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-medium text-ink">Delete Student</h3>
                <p className="text-xs text-ink/60">This action cannot be undone.</p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 text-xs text-rose-900 space-y-1">
              <p>
                Are you sure you want to permanently remove <strong className="font-medium text-rose-950">{deleteStudentTarget.full_name}</strong>
                {deleteStudentTarget.matric_no ? ` (${deleteStudentTarget.matric_no})` : ''}?
              </p>
              <p className="text-[11px] text-rose-800/80">
                All associated attendance history records for this student will also be removed.
              </p>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={deletingStudent}
                onClick={() => setDeleteStudentTarget(null)}
                className="flex-1 min-h-[42px] rounded-lg border border-line bg-white py-2.5 text-sm font-medium text-ink hover:bg-mist transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingStudent}
                onClick={() => handleDeleteStudent(deleteStudentTarget)}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-600 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-rose-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {deletingStudent ? 'Deleting…' : 'Yes, Delete Student'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* WHATSAPP MESSAGE TEMPLATE MODAL (Principal only)               */}
      {/* ============================================================== */}
      {showTemplateModal && isPrincipal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-xs"
          onClick={() => !savingTemplate && setShowTemplateModal(false)}
        >
          <form
            onSubmit={handleSaveTemplate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl sm:p-7 border border-line space-y-4"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-emerald-700">
                <WhatsAppIcon className="h-5 w-5" />
                <h3 className="text-lg font-medium text-ink">WhatsApp Message Template</h3>
              </div>
              <button
                type="button"
                disabled={savingTemplate}
                onClick={() => setShowTemplateModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-mist text-ink/60 hover:text-ink cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-ink/65 leading-relaxed">
              Customize the default message prefilled when you or a teacher clicks a student&apos;s WhatsApp button. Leave it empty to open a blank WhatsApp DM.
            </p>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-ink/80" htmlFor="wa-template-input">
                  Default Message (Optional)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setTemplateDraft((prev) =>
                        prev.includes('{{first_name}}')
                          ? prev
                          : `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}{{first_name}}`
                      )
                    }
                    className="rounded-md bg-brand/10 px-2.5 py-1 text-[11px] font-medium text-brand hover:bg-brand/15 cursor-pointer"
                  >
                    + Insert {'{{first_name}}'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTemplateDraft((prev) =>
                        prev.includes('{{missed_classes}}')
                          ? prev
                          : `${prev}${prev && !prev.endsWith('\n') && !prev.endsWith(' ') ? '\n' : ''}{{missed_classes}}`
                      )
                    }
                    className="rounded-md bg-brand/10 px-2.5 py-1 text-[11px] font-medium text-brand hover:bg-brand/15 cursor-pointer"
                  >
                    + Insert {'{{missed_classes}}'}
                  </button>
                </div>
              </div>
              <textarea
                id="wa-template-input"
                rows={4}
                value={templateDraft}
                onChange={(e) => setTemplateDraft(e.target.value)}
                placeholder="Hi {{first_name}}, just informing you that class holds today. We hope to see you there!"
                className="w-full rounded-xl border border-line bg-white p-3 text-sm font-medium text-ink focus:border-brand focus:outline-hidden"
              />
            </div>

            {/* Live Preview */}
            <div className="rounded-xl border border-line bg-mist/40 p-3.5 space-y-1">
              <p className="text-[11px] font-medium uppercase tracking-wide text-ink/50">
                Live Preview (e.g. Rachael)
              </p>
              <p className="text-xs font-medium text-ink/85 whitespace-pre-wrap">
                {templateDraft.trim()
                  ? formatWhatsAppTemplate(templateDraft, 'Rachael Peace', {
                      missedClasses: ['Introductory Class', 'Salvation Class', 'Faith Class'],
                    })
                  : 'No template configured — WhatsApp links will open an empty chat.'}
              </p>
            </div>

            {templateError && <p className="text-xs font-medium text-rose-600">{templateError}</p>}
            {templateFeedback && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircleIcon className="h-4 w-4" />
                <span>{templateFeedback}</span>
              </p>
            )}

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="submit"
                disabled={savingTemplate}
                className="flex-1 min-h-[42px] rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
              >
                {savingTemplate ? 'Saving…' : 'Save Template'}
              </button>
              {templateDraft.trim() && (
                <button
                  type="button"
                  disabled={savingTemplate}
                  onClick={() => setTemplateDraft('')}
                  className="min-h-[42px] rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={savingTemplate}
                onClick={() => setShowTemplateModal(false)}
                className="min-h-[42px] rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-mist cursor-pointer"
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
