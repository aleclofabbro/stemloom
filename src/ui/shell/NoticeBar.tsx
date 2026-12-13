// The notice, on a line of its own above the footer: it takes room from the
// grid instead of lying over it. Good news leaves by itself, unless it is
// being read (pointed at, or holding the focus).

import { useEffect, useState } from 'preact/hooks'
import { noticeLifetime, type Notice } from './notice.ts'

type NoticeBarProps = { readonly notice: Notice; readonly onDismiss: () => void }

export const NoticeBar = ({ notice, onDismiss }: NoticeBarProps) => {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const lifetime = noticeLifetime(notice)
    if (lifetime === undefined || held) return undefined
    const timer = setTimeout(onDismiss, lifetime)
    return () => {
      clearTimeout(timer)
    }
  }, [notice, held])
  // The next notice starts unread, wherever the pointer was left.
  useEffect(() => {
    if (notice.type === 'none') setHeld(false)
  }, [notice])
  if (notice.type === 'none') return null
  const hold = () => {
    setHeld(true)
  }
  const release = () => {
    setHeld(false)
  }
  return (
    <div
      class={`notice notice--${notice.type}`}
      role={notice.type === 'error' ? 'alert' : 'status'}
      onPointerEnter={hold}
      onPointerLeave={release}
      onFocusIn={hold}
      onFocusOut={release}
    >
      <span>{notice.text}</span>
      <button type="button" class="button button--icon" aria-label="Dismiss" title="Dismiss" onClick={onDismiss}>
        ×
      </button>
    </div>
  )
}
