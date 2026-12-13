// The key control in the header: closed, it only says where the key is. Open,
// it closes once a key is given, with Escape, or with a press elsewhere.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { ApiKeyControls, ApiKeyState } from './useApiKey.ts'

type ApiKeyPanelProps = { readonly apiKey: ApiKeyControls }

/** How every ElevenLabs key begins: one that does not is most likely something else pasted by mistake. */
const keyPrefix = 'sk_'

export const ApiKeyPanel = ({ apiKey }: ApiKeyPanelProps) => {
  const [draft, setDraft] = useState('')
  const [remember, setRemember] = useState(apiKey.state.type === 'remembered')
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDetailsElement>(null)
  const { state } = apiKey
  const close = () => {
    setOpen(false)
  }
  useEffect(() => {
    if (!open) return undefined
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Node && panel.current?.contains(event.target) !== true) close()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Handled here: the same press does not also close what is behind the panel.
      event.preventDefault()
      close()
      panel.current?.querySelector('summary')?.focus()
    }
    document.addEventListener('pointerdown', onPress)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPress)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const typed = draft.trim()
  return (
    <details
      ref={panel}
      class="key-panel"
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open)
      }}
    >
      <summary class="button">
        <span class={`status-dot status-dot--${state.type}`} aria-hidden="true" />
        {summaryText(state)}
      </summary>
      <form
        class="key-panel__body"
        onSubmit={(event) => {
          event.preventDefault()
          apiKey.use({ key: draft, remember })
          setDraft('')
          close()
        }}
      >
        <label class="field">
          <span class="field__label">ElevenLabs API key</span>
          <input
            class="input"
            type="password"
            autocomplete="off"
            spellcheck={false}
            placeholder={state.type === 'none' ? 'sk_…' : 'Replace the key'}
            value={draft}
            onInput={(event) => {
              setDraft(event.currentTarget.value)
            }}
          />
        </label>
        {typed !== '' && !typed.startsWith(keyPrefix) ? (
          <p class="hint hint--warning" role="status">
            ElevenLabs keys start with {keyPrefix}: this one will most likely be refused.
          </p>
        ) : null}
        <label class="check">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => {
              setRemember(event.currentTarget.checked)
              apiKey.setRemembered(event.currentTarget.checked)
            }}
          />
          Remember on this device
        </label>
        <div class="key-panel__actions">
          <button type="submit" class="button button--primary" disabled={typed === ''}>
            Use key
          </button>
          <button
            type="button"
            class="button button--tonal"
            disabled={state.type === 'none'}
            onClick={() => {
              apiKey.forget()
              setRemember(false)
            }}
          >
            Forget key
          </button>
        </div>
        <p class="hint">
          Use a restricted key: Music Generation and Sound Effects only, a credit limit, an expiry, and auto-disable if
          leaked. The key stays in this tab&apos;s memory unless you tick Remember, and is sent only to api.elevenlabs.io.
        </p>
      </form>
    </details>
  )
}

const summaryText = (state: ApiKeyState): string => {
  switch (state.type) {
    case 'none':
      return 'API key'
    case 'in_memory':
      return 'Key in memory'
    case 'remembered':
      return 'Key remembered'
  }
}
