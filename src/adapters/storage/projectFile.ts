// A whole project in one file, to save it or move it to another browser: a zip
// with facts.json (the log, with a format tag and version) and the audio the
// facts refer to, as audio/<id>.<format>.

import { strFromU8, strToU8, unzipSync, zipSync, type ZippableFile } from 'fflate'
import { tryit } from 'radashi'
import { audioIdsIn } from '../../domain/facts.ts'
import type { AudioId } from '../../domain/fragment.ts'
import type { AudioFormat } from '../../domain/generation.ts'
import { failed, ok, type Result } from '../../domain/result.ts'
import { describePath } from './decode.ts'
import { decodeFacts } from './factsJson.ts'
import type { ProjectContents, StoredAudio } from './projectContents.ts'

export const projectFormat = 'stemloom-project'

/**
 * The version written. Version 1 is still read: its facts carry the metadata
 * in its first shape, which the decoder reads into today's.
 */
export const projectVersion = 2

const readableVersions: readonly unknown[] = [1, projectVersion]

export type ProjectFileProblem =
  | { readonly type: 'not_a_zip'; readonly message: string }
  | { readonly type: 'missing_facts' }
  | { readonly type: 'unreadable_facts'; readonly message: string }
  | { readonly type: 'unsupported_format'; readonly message: string }
  | { readonly type: 'invalid_fact'; readonly at: string; readonly expected: string }
  | { readonly type: 'missing_audio'; readonly audioId: AudioId }

const factsFileName = 'facts.json'

export const writeProjectFile = ({ facts, audio }: ProjectContents): Uint8Array => {
  const header = { format: projectFormat, version: projectVersion, facts }
  // Audio is compressed already: stored as it is.
  const audioFiles = audio.map(
    ({ id, audio: { format, bytes } }): [string, ZippableFile] => [audioPathOf({ id, format }), [bytes, { level: 0 }]],
  )
  return zipSync({ [factsFileName]: strToU8(JSON.stringify(header, null, 2)), ...Object.fromEntries(audioFiles) })
}

export const readProjectFile = (file: Uint8Array): Result<ProjectContents, ProjectFileProblem> => {
  const [zipError, entries] = tryit(unzipSync)(file)
  if (zipError !== undefined) return failed({ type: 'not_a_zip', message: zipError.message })
  const factsBytes = entries[factsFileName]
  if (factsBytes === undefined) return failed({ type: 'missing_facts' })
  const facts = readFactsJson(factsBytes)
  if (facts.type === 'failed') return facts
  const audio = audioOf({ entries, audioIds: audioIdsIn(facts.value) })
  return audio.type === 'failed' ? audio : ok({ facts: facts.value, audio: audio.value })
}

// --- one level down ------------------------------------------------------------------------

type AudioPathInput = { readonly id: AudioId; readonly format: AudioFormat }

const audioPathOf = ({ id, format }: AudioPathInput): string => `audio/${id}.${format}`

const readFactsJson = (bytes: Uint8Array): Result<ProjectContents['facts'], ProjectFileProblem> => {
  const [parseError, json] = tryit(() => JSON.parse(strFromU8(bytes)) as unknown)()
  if (parseError !== undefined) return failed({ type: 'unreadable_facts', message: parseError.message })
  const header = typeof json === 'object' && json !== null ? (json as Readonly<Record<string, unknown>>) : {}
  if (header['format'] !== projectFormat || !readableVersions.includes(header['version']))
    return failed({
      type: 'unsupported_format',
      message: `Expected ${projectFormat} version ${readableVersions.join(' or ')}.`,
    })
  const decoded = decodeFacts(header['facts'])
  if (decoded.type === 'failed')
    return failed({
      type: 'invalid_fact',
      at: describePath(['facts', ...decoded.error.path]),
      expected: decoded.error.expected,
    })
  return decoded
}

type AudioOfInput = { readonly entries: Readonly<Record<string, Uint8Array>>; readonly audioIds: readonly AudioId[] }

// Every audio the facts refer to must be in the file; extra files are ignored.
const audioOf = ({ entries, audioIds }: AudioOfInput): Result<readonly StoredAudio[], ProjectFileProblem> => {
  const inFile = Object.entries(entries).flatMap(([path, bytes]) => storedAudioAt({ path, bytes }))
  const available = new Map(inFile.map((stored) => [stored.id, stored]))
  const missing = audioIds.find((id) => !available.has(id))
  if (missing !== undefined) return failed({ type: 'missing_audio', audioId: missing })
  return ok(audioIds.flatMap((id) => available.get(id) ?? []))
}

const audioPath = /^audio\/(.+)\.(mp3|wav)$/

type ZipEntry = { readonly path: string; readonly bytes: Uint8Array }

const storedAudioAt = ({ path, bytes }: ZipEntry): readonly StoredAudio[] => {
  const [, id, format] = audioPath.exec(path) ?? []
  return id === undefined || (format !== 'mp3' && format !== 'wav') ? [] : [{ id, audio: { format, bytes } }]
}
