// The state of one generation request, as the interface shows it.

import type { RequestError } from '../../app/generate.ts'

export type RequestState =
  | { readonly type: 'idle' }
  | { readonly type: 'running' }
  | { readonly type: 'done'; readonly message: string }
  | { readonly type: 'failed'; readonly error: RequestError }

export const idleRequest: RequestState = { type: 'idle' }
