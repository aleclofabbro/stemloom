// ElevenLabs error replies, read defensively and named in the port's words.
// Two body shapes are known (verified on the live API, 13 Dec 2026):
//   described:  {"detail":{"type","code","status","message","request_id","param"?,"data"?}}
//   validation: {"detail":[{"type","loc":[...],"msg","input"}]}  (FastAPI, 422)
// `status` is the legacy field, `code` the current one; `bad_prompt` is documented
// on `status`, with the suggestion in `detail.data.prompt_suggestion`.

import { isArray, isPlainObject, isString } from 'radashi'
import type { GenerationError, RequestLimit } from '../../domain/generation.ts'

export type ErrorDetail =
  | {
      readonly shape: 'described'
      readonly reasons: readonly string[]
      readonly message: string | undefined
      readonly promptSuggestion: string | undefined
    }
  | { readonly shape: 'validation'; readonly issues: readonly string[] }
  | { readonly shape: 'unreadable' }

export type FailedReply = { readonly status: number; readonly detail: ErrorDetail }

// --- naming the failure -----------------------------------------------------

const quotaReasons = new Set(['quota_exceeded', 'insufficient_credits', 'daily_generation_limit_reached'])

export const nameFailure = ({ status, detail }: FailedReply): GenerationError => {
  const reasons = detail.shape === 'described' ? detail.reasons : []
  const message = describeDetail({ status, detail })
  if (reasons.includes('bad_prompt') || reasons.includes('bad_composition_plan'))
    return { type: 'bad_prompt', message, suggestion: suggestionOf(detail) }
  if (status === 402 || reasons.some((reason) => quotaReasons.has(reason)))
    return { type: 'quota_exhausted', message }
  if (status === 401) return { type: 'invalid_key', message }
  if (status === 403) return { type: 'not_available_on_plan', message }
  if (status === 429) return { type: 'rate_limited', limit: limitOf(reasons), message }
  if (status === 400 || status === 422) return { type: 'invalid_request', message }
  if (status >= 500) return { type: 'service_unavailable', status, message }
  return { type: 'unexpected_response', status, message }
}

const suggestionOf = (detail: ErrorDetail): string | undefined =>
  detail.shape === 'described' ? detail.promptSuggestion : undefined

const limitOf = (reasons: readonly string[]): RequestLimit => {
  if (reasons.includes('concurrent_limit_exceeded')) return 'concurrency'
  if (reasons.includes('system_busy')) return 'system_busy'
  return 'requests'
}

const describeDetail = ({ status, detail }: FailedReply): string => {
  switch (detail.shape) {
    case 'described':
      return detail.message ?? detail.reasons[0] ?? `HTTP ${String(status)}`
    case 'validation':
      return detail.issues.length > 0 ? detail.issues.join('; ') : `HTTP ${String(status)}`
    case 'unreadable':
      return `HTTP ${String(status)}`
  }
}

// --- reading the body ---------------------------------------------------------

export const readErrorDetail = (body: unknown): ErrorDetail => {
  const detail = isPlainObject(body) ? (body as Record<string, unknown>)['detail'] : undefined
  if (isString(detail))
    return { shape: 'described', reasons: [], message: detail, promptSuggestion: undefined }
  if (isArray(detail)) return { shape: 'validation', issues: detail.map(readValidationIssue) }
  if (isPlainObject(detail)) return readDescribedDetail(detail as Record<string, unknown>)
  return { shape: 'unreadable' }
}

const readDescribedDetail = (detail: Record<string, unknown>): ErrorDetail => ({
  shape: 'described',
  reasons: [detail['code'], detail['status'], detail['type']].filter(isString),
  message: stringOrUndefined(detail['message']),
  promptSuggestion: stringOrUndefined(fieldOf(detail['data'], 'prompt_suggestion')),
})

const readValidationIssue = (issue: unknown): string => {
  const message = stringOrUndefined(fieldOf(issue, 'msg')) ?? 'invalid value'
  const location = fieldOf(issue, 'loc')
  const field = isArray(location) ? location.filter((part) => part !== 'body').join('.') : ''
  return field === '' ? message : `${field}: ${message}`
}

const fieldOf = (value: unknown, key: string): unknown =>
  isPlainObject(value) ? (value as Record<string, unknown>)[key] : undefined

const stringOrUndefined = (value: unknown): string | undefined => (isString(value) ? value : undefined)
