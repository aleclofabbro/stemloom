// The key control in the header: closed, it only says where the key is.

import { useState } from 'preact/hooks'
import type { ApiKeyControls, ApiKeyState } from './useApiKey.ts'

type ApiKeyPanelProps = { readonly apiKey: ApiKeyControls }

export const ApiKeyPanel = ({ apiKey }: ApiKeyPanelProps) => {
  const [draft, setDraft] = useState('')
  const [remember, setRemember] = useState(apiKey.state.type === 'remembered')
  const { state } = apiKey
  return (
    <details class="key-panel">
      <summary class="button button--ghost">
        <span class={`status-dot status-dot--${state.type}`} aria-hidden="true" />
        {summaryText(state)}
      </summary>
      <form
        class="key-panel__body"
        onSubmit={(event) => {
          event.preventDefault()
          apiKey.use({ key: draft, remember })
          setDraft('')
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
          <button type="submit" class="button button--primary" disabled={draft.trim() === ''}>
            Use key
          </button>
          <button
            type="button"
            class="button button--ghost"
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
