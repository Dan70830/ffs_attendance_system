import { supabase } from './supabase'

const TEMPLATE_KEY = 'whatsapp_template'
let cachedTemplate = undefined

export function extractFirstName(fullName) {
  if (!fullName) return ''
  return String(fullName).trim().split(/\s+/)[0] || ''
}

export function formatWhatsAppTemplate(template, fullName) {
  if (!template || !String(template).trim()) return ''
  const firstName = extractFirstName(fullName)
  return String(template).replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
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
