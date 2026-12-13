import type { Notice } from './notice.ts'

type NoticeBarProps = { readonly notice: Notice; readonly onDismiss: () => void }

export const NoticeBar = ({ notice, onDismiss }: NoticeBarProps) =>
  notice.type === 'none' ? null : (
    <div class={`notice notice--${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
      <span>{notice.text}</span>
      <button type="button" class="button button--icon" aria-label="Dismiss" title="Dismiss" onClick={onDismiss}>
        ×
      </button>
    </div>
  )
