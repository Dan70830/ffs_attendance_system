import { supabase } from './supabase'

const TEMPLATE_KEY = 'whatsapp_template'
let cachedTemplate = undefined

export function extractFirstName(fullName) {
  if (!fullName) return ''
  return String(fullName).trim().split(/\s+/)[0] || ''
}

export function isStudentPrayerMeeting(title) {
  return /student\s+prayer\s+meeting/i.test(String(title || ''))
}

export function getMissedClassesText(studentId, events = []) {
  if (!studentId || !Array.isArray(events) || events.length === 0) return ''

  const missed = events
    .filter((ev) => {
      if (!ev || ev.status === 'scheduled') return false
      if (isStudentPrayerMeeting(ev.title)) return false
      const attendance = Array.isArray(ev.attendance) ? ev.attendance : []
      return !attendance.some((a) => a.student_id === studentId)
    })
    .sort((a, b) => String(a.event_date || '').localeCompare(String(b.event_date || '')))

  if (missed.length === 0) return 'None'
  return missed.map((ev, idx) => `${idx + 1}. ${ev.title || 'Class attendance'}`).join('\n')
}

export function formatWhatsAppTemplate(template, fullName, options = {}) {
  if (!template || !String(template).trim()) return ''
  const firstName = extractFirstName(fullName)
  const missedClasses =
    typeof options.missedClasses === 'string'
      ? options.missedClasses
      : Array.isArray(options.missedClasses)
        ? options.missedClasses.map((t, i) => `${i + 1}. ${t}`).join('\n')
        : ''

  return String(template)
    .replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*missed_classes\s*\}\}/gi, missedClasses)
}

// Format a phone number into a clickable WhatsApp DM link (https://wa.me/...)
// Defaults local Nigerian numbers starting with '0' (e.g. 0810...) to +234.
// If message is provided and non-empty, appends ?text=... so the teacher can review & press Send.
export function getWhatsAppUrl(phone, message = '') {
  if (!phone) return null
  const digits = String(phone).replace(/\D/g, '')
  if (!digits) return null

  let normalized = digits
  if (digits.startsWith('0') && digits.length === 11) {
    normalized = `234${digits.slice(1)}`
  }

  const baseUrl = `https://wa.me/${normalized}`
  const cleanMsg = message ? String(message).trim() : ''
  if (!cleanMsg) return baseUrl

  return `${baseUrl}?text=${encodeURIComponent(cleanMsg)}`
}

export async function fetchWhatsAppTemplate({ forceRefresh = false } = {}) {
  if (!forceRefresh && cachedTemplate !== undefined) {
    return cachedTemplate
  }

  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', TEMPLATE_KEY)
      .maybeSingle()

    if (error) {
      // Gracefully fall back to empty template if table doesn't exist yet
      return ''
    }

    cachedTemplate = data?.value || ''
    return cachedTemplate
  } catch {
    return ''
  }
}

export async function saveWhatsAppTemplate(templateText, userId) {
  const cleanValue = templateText ? String(templateText).trim() : ''

  const { data, error } = await supabase
    .from('app_settings')
    .upsert(
      {
        key: TEMPLATE_KEY,
        value: cleanValue || null,
        updated_by: userId || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    )
    .select('value')

  if (error) {
    return { error }
  }

  cachedTemplate = data?.[0]?.value || cleanValue || ''
  return { data: cachedTemplate, error: null }
}
