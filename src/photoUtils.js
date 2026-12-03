import { supabase } from './supabase'

const BUCKET = 'student-photos'
const URL_TTL_SECONDS = 3600 // 1 hour
const CACHE_MARGIN_MS = 60 * 1000 // Refresh 1 min before expiry

// In-memory cache: photo_path -> { url, expiresAt }
const signedUrlCache = new Map()

export function getCachedPhotoUrl(photoPath) {
  if (!photoPath) return null
  const entry = signedUrlCache.get(photoPath)
  if (!entry) return null
  if (Date.now() > entry.expiresAt - CACHE_MARGIN_MS) {
    signedUrlCache.delete(photoPath)
    return null
  }
  return entry.url
}

export function invalidateCachedPhotoUrl(photoPath) {
  if (photoPath) signedUrlCache.delete(photoPath)
}

/**
 * Batch-fetches signed URLs for an array of photo_path strings and returns a Map(path -> url).
 * Uses in-memory cache to avoid redundant network requests.
 */
export async function resolveStudentPhotoUrls(photoPaths = []) {
  const uniquePaths = Array.from(new Set(photoPaths.filter(Boolean)))
  const result = new Map()
  const toFetch = []

  for (const p of uniquePaths) {
    const cached = getCachedPhotoUrl(p)
    if (cached) {
      result.set(p, cached)
    } else {
      toFetch.push(p)
    }
  }

  if (toFetch.length === 0) return result

  // Supabase createSignedUrls accepts an array of paths
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(toFetch, URL_TTL_SECONDS)

  if (!error && Array.isArray(data)) {
    const expiresAt = Date.now() + URL_TTL_SECONDS * 1000
    for (const item of data) {
      if (item.signedUrl && item.path) {
        signedUrlCache.set(item.path, { url: item.signedUrl, expiresAt })
        result.set(item.path, item.signedUrl)
      }
    }
  }

  return result
}

/**
 * Resizes an image File preserving aspect ratio (maxSide = 720px) and encodes as high-quality WebP.
 * Crisp for both Retina avatars and full-image lightbox previews while staying ~45-90 KB.
 */
export async function compressImageToWebP(file, maxSide = 720, quality = 0.9) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const targetWidth = Math.max(1, Math.round(bitmap.width * scale))
  const targetHeight = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight)
  bitmap.close()

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Could not encode image as WebP.'))
      },
      'image/webp',
      quality
    )
  })
}
