import { useState } from 'react'
import { getCachedPhotoUrl } from './photoUtils'

function getInitials(name) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

const SIZE_CLASSES = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-10 w-10 text-xs',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-xl',
}

export default function StudentAvatar({
  name,
  photoPath,
  photoUrl,
  size = 'sm',
  className = '',
}) {
  const [imgError, setImgError] = useState(false)
  const resolvedUrl = photoUrl || getCachedPhotoUrl(photoPath)
  const sizeCls = SIZE_CLASSES[size] || SIZE_CLASSES.sm

  if (resolvedUrl && !imgError) {
    return (
      <img
        src={resolvedUrl}
        alt={name ? `${name} profile` : 'Student photo'}
        onError={() => setImgError(true)}
        loading="lazy"
        className={`${sizeCls} shrink-0 rounded-full object-cover object-top border border-line bg-mist ${className}`}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeCls} inline-flex shrink-0 items-center justify-center rounded-full bg-brand/10 font-medium text-brand border border-brand/15 ${className}`}
    >
      {getInitials(name)}
    </span>
  )
}
