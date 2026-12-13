import { explainRequestError } from '../messages.ts'
import type { RequestState } from './requestState.ts'

type RequestStatusProps = { readonly state: RequestState; readonly runningText: string }

export const RequestStatus = ({ state, runningText }: RequestStatusProps) => {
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
    case 'failed': {
      const { title, detail } = explainRequestError(state.error)
      return (
        <div class="status status--failed" role="alert">
          <strong>{title}</strong>
          {detail === undefined ? null : <span>{detail}</span>}
        </div>
      )
    }
  }
}
