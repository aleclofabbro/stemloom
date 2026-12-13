// The user's ElevenLabs key: in this tab's memory by default, on this device
// only when they tick "remember", gone from both with "forget".

import { useMemo, useState } from 'preact/hooks'
import { createRememberedKey } from '../../adapters/storage/rememberedKey.ts'

export type ApiKeyState =
  | { readonly type: 'none' }
  | { readonly type: 'in_memory'; readonly key: string }
  | { readonly type: 'remembered'; readonly key: string }

export type ApiKeyControls = {
  readonly state: ApiKeyState
  readonly use: (input: { readonly key: string; readonly remember: boolean }) => void
  readonly setRemembered: (remember: boolean) => void
  readonly forget: () => void
}

export const useApiKey = (): ApiKeyControls => {
  const storage = useMemo(() => createRememberedKey(localStorage), [])
  const [state, setState] = useState<ApiKeyState>(() => {
    const remembered = storage.read()
    return remembered === undefined ? { type: 'none' } : { type: 'remembered', key: remembered }
  })
  return {
    state,
    use: ({ key, remember }) => {
      const trimmed = key.trim()
      if (trimmed === '') return
      if (remember) storage.remember(trimmed)
      else storage.forget()
      setState({ type: remember ? 'remembered' : 'in_memory', key: trimmed })
    },
    setRemembered: (remember) => {
      if (state.type === 'none') return
      if (remember) storage.remember(state.key)
      else storage.forget()
      setState({ type: remember ? 'remembered' : 'in_memory', key: state.key })
    },
    forget: () => {
      storage.forget()
      setState({ type: 'none' })
    },
  }
}
