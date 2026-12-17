// One HTTP call to the ElevenLabs API, from the browser or Node: fetch with the
// user's key, and the reply as bytes or as a named failure. Network failures
// become values too, so nothing reaches the UI as an exception.

import { tryit } from 'radashi'
import type { GenerationError, GenerationResult } from '../../domain/generation.ts'
import { failed, ok } from '../../domain/result.ts'
import { nameFailure, readErrorDetail } from './errorBody.ts'
import { boundaryOf, readParts, type Part } from './multipart.ts'

export const apiBaseUrl = 'https://api.elevenlabs.io'

export type Fetch = typeof globalThis.fetch

export type ApiBody =
  | { readonly type: 'json'; readonly value: Readonly<Record<string, unknown>> }
  | { readonly type: 'form'; readonly value: FormData }

export type ApiCall = {
  readonly fetch: Fetch
  readonly apiKey: string
  readonly path: string
  readonly query: Readonly<Record<string, string>>
  readonly body: ApiBody
}

/** Posts to the API and gives back the file of a successful reply. */
export const postForBytes = async (call: ApiCall): Promise<GenerationResult<Uint8Array>> => {
  const reply = await post(call)
  return reply.type === 'failed' ? reply : checkFileBody(reply.value)
}

/** Posts to the API and gives back the JSON of a successful reply, still to be read field by field. */
export const postForJson = async (call: ApiCall): Promise<GenerationResult<unknown>> => {
  const reply = await post(call)
  if (reply.type === 'failed') return reply
  const json = parseJson(reply.value.body)
  return json === undefined
    ? failed({ type: 'unexpected_response', status: reply.value.status, message: 'A reply that is not JSON.' })
    : ok(json)
}

/** Posts to the API and gives back the parts of a successful multipart reply. */
export const postForParts = async (call: ApiCall): Promise<GenerationResult<readonly Part[]>> => {
  const reply = await post(call)
  if (reply.type === 'failed') return reply
  const { status, contentType, body } = reply.value
  const boundary = boundaryOf(contentType)
  const parts = boundary === undefined ? [] : readParts({ body, boundary })
  return parts.length === 0 ? failed({ type: 'unexpected_response', status, message: 'A reply that is not multipart.' }) : ok(parts)
}

const post = async (call: ApiCall): Promise<GenerationResult<SuccessReply>> => {
  const [sendError, response] = await tryit(call.fetch)(urlOf(call), requestOf(call))
  if (sendError !== undefined) return failed(networkFailure(sendError))
  const [readError, body] = await tryit(readBytes)(response)
  if (readError !== undefined) return failed(networkFailure(readError))
  if (!response.ok) return failed(nameFailure({ status: response.status, detail: readErrorDetail(parseJson(body)) }))
  return ok({ status: response.status, contentType: response.headers.get('content-type'), body })
}

const urlOf = ({ path, query }: ApiCall): string => {
  const url = new URL(path, apiBaseUrl)
  Object.entries(query).forEach(([name, value]) => {
    url.searchParams.set(name, value)
  })
  return url.href
}

const requestOf = ({ apiKey, body }: ApiCall): RequestInit =>
  body.type === 'json'
    ? {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify(body.value),
      }
    : // fetch sets the multipart boundary itself.
      { method: 'POST', headers: { 'xi-api-key': apiKey }, body: body.value }

const readBytes = async (response: Response): Promise<Uint8Array> => new Uint8Array(await response.arrayBuffer())

type SuccessReply = { readonly status: number; readonly contentType: string | null; readonly body: Uint8Array }

// Where a file is expected, JSON or nothing at all is a surprise.
const checkFileBody = ({ status, contentType, body }: SuccessReply): GenerationResult<Uint8Array> => {
  if (body.length === 0) return failed({ type: 'unexpected_response', status, message: 'Empty reply.' })
  if (contentType?.includes('json') === true)
    return failed({ type: 'unexpected_response', status, message: 'A JSON reply instead of a file.' })
  return ok(body)
}

const networkFailure = (error: Error): GenerationError => ({ type: 'network', message: error.message })

// An error body that is not JSON reads as nothing: the status alone names the failure.
const parseJson = (body: Uint8Array): unknown => tryit(jsonOf)(new TextDecoder().decode(body))[1]

const jsonOf = (text: string): unknown => JSON.parse(text)
