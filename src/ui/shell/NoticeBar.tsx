// The notice, on a line of its own above the footer: it takes room from the
// grid instead of lying over it. Good news leaves by itself, unless it is
// being read (pointed at, or holding the focus); it can carry a button, the
// way back from what it tells. A question shows its two answers, and Escape
// is the one that changes nothing.

import { useEffect, useState } from 'preact/hooks'
import { noticeLifetime, type Notice, type NoticeAction } from './notice.ts'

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
      role={notice.type === 'info' ? 'status' : 'alert'}
      onPointerEnter={hold}
      onPointerLeave={release}
      onFocusIn={hold}
      onFocusOut={release}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        onDismiss()
      }}
    >
      <span>{notice.text}</span>
      {notice.type === 'info' && notice.action !== undefined ? <ActionButton action={notice.action} onDone={onDismiss} /> : null}
      {notice.type === 'question' ? (
        <>
          {/* The way out first, and with the focus: a stray Enter keeps what is there. */}
          <button ref={focusOnce} type="button" class="button button--tonal button--small" onClick={onDismiss}>
            {notice.no}
          </button>
          <ActionButton action={notice.yes} onDone={onDismiss} />
        </>
      ) : (
        <button type="button" class="button button--icon" aria-label="Dismiss" title="Dismiss" onClick={onDismiss}>
          ×
        </button>
      )}
    </div>
  )
}

const focusOnce = (button: HTMLButtonElement | null): void => {
  button?.focus()
}

type ActionButtonProps = { readonly action: NoticeAction; readonly onDone: () => void }

// The notice has said its piece once its button is pressed; what the action then has to say comes after.
const ActionButton = ({ action, onDone }: ActionButtonProps) => (
  <button
    type="button"
    class="button button--soft button--small"
    onClick={() => {
      onDone()
      action.run()
    }}
  >
    {action.label}
  </button>
)
