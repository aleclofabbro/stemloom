import { explainRequestError } from '../messages.ts'
import type { RequestState } from './requestState.ts'

type RequestStatusProps = {
  readonly state: RequestState
  readonly runningText: string
  /** Puts a prompt suggested by a refusal into the brief, to send again. */
  readonly onUseSuggestion?: ((suggestion: string) => void) | undefined
}

export const RequestStatus = ({ state, runningText, onUseSuggestion }: RequestStatusProps) => {
  switch (state.type) {
    case 'idle':
      return null
    case 'running':
      return (
        <p class="status status--running" role="status">
          <span class="spinner" aria-hidden="true" />
          {runningText}
        </p>
      )
    case 'done':
      return (
        <p class="status status--done" role="status">
          {state.message}
        </p>
      )
    case 'done_with_warning':
      return (
        <div class="status status--done" role="status">
          <span>{state.message}</span>
          <span class="hint hint--warning">{state.warning}</span>
        </div>
      )
    case 'failed': {
      const { title, detail } = explainRequestError(state.error)
      const suggestion = state.error.type === 'bad_prompt' ? state.error.suggestion : undefined
      return (
        <div class="status status--failed" role="alert">
          <strong>{title}</strong>
          {detail === undefined ? null : <span>{detail}</span>}
          {suggestion === undefined || onUseSuggestion === undefined ? null : (
            <button
              type="button"
              class="button button--tonal button--small status__action"
              onClick={() => {
                onUseSuggestion(suggestion)
              }}
            >
              Use the suggestion
            </button>
          )}
        </div>
      )
    }
  }
}
