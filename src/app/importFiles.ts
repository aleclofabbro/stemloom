// Importing audio files into the library, as dropped or picked: each file is
// kept or left out with its reason, and one does not stop the others. A file
// already in the library (same name, same length) is left out: it would be a
// second copy to tell apart. What a file declares comes from the tags inside
// it (ACID, ID3) and from its name.

import { readFileTags } from '../adapters/audio/fileTags.ts'
import type { Fact } from '../domain/facts.ts'
import { fragmentNameOfFile } from '../domain/fileName.ts'
import { metadataOfImportedFile } from '../domain/fileTags.ts'
import type { Fragment } from '../domain/fragment.ts'
import type { AudioFormat } from '../domain/generation.ts'
import { importedTwin } from '../domain/library.ts'
import { packTagOf, type TagName } from '../domain/tags.ts'
import { keepNewAudio, measureNewAudio, type AudioRefusal } from './newAudio.ts'
import type { AppPorts } from './ports.ts'

/** The part of a browser File the import reads. */
export type FileToImport = {
  readonly name: string
  /** MIME type, possibly empty. */
  readonly type: string
  readonly arrayBuffer: () => Promise<ArrayBuffer>
  /** The folder it was dropped in, if it came in one: its fragment is tagged with it as a pack. */
  readonly folder?: string
}

export type SkipReason =
  | { readonly type: 'not_mp3_or_wav' }
  | AudioRefusal
  /** The same file is in the library already, under this name. */
  | { readonly type: 'already_in_library'; readonly name: string }

export type SkippedFile = { readonly fileName: string; readonly reason: SkipReason }

export type ImportOutcome = { readonly facts: readonly Fact[]; readonly skipped: readonly SkippedFile[] }

export type ImportAudioFilesInput = {
  readonly ports: AppPorts
  /** The library as it is: what is in it already is not imported again. */
  readonly library: readonly Fragment[]
  readonly files: readonly FileToImport[]
}

export const importAudioFiles = async ({ ports, library, files }: ImportAudioFilesInput): Promise<ImportOutcome> => {
  let outcome: ImportOutcome = { facts: [], skipped: [] }
  let known = library
  // One at a time: facts are appended in the order the files came.
  for (const file of files) {
    const imported = await importAudioFile({ ports, library: known, file })
    if (imported.type === 'imported') {
      outcome = { ...outcome, facts: [...outcome.facts, imported.fact] }
      known = [...known, imported.fragment]
    } else outcome = { ...outcome, skipped: [...outcome.skipped, { fileName: file.name, reason: imported.reason }] }
  }
  return outcome
}

type FileOutcome =
  | { readonly type: 'imported'; readonly fact: Fact; readonly fragment: Fragment }
  | { readonly type: 'skipped'; readonly reason: SkipReason }

type ImportAudioFileInput = { readonly ports: AppPorts; readonly library: readonly Fragment[]; readonly file: FileToImport }

const importAudioFile = async ({ ports, library, file }: ImportAudioFileInput): Promise<FileOutcome> => {
  const format = audioFormatOfFile(file)
  if (format === undefined) return { type: 'skipped', reason: { type: 'not_mp3_or_wav' } }
  const measured = await measureNewAudio({ ports, audio: { format, bytes: new Uint8Array(await file.arrayBuffer()) } })
  if (measured.type === 'failed') return { type: 'skipped', reason: measured.error }
  const twin = importedTwin({ library, fileName: file.name, audibleSeconds: measured.value.audibleSeconds })
  if (twin !== undefined) return { type: 'skipped', reason: { type: 'already_in_library', name: twin.name } }
  const entry = await keepNewAudio({
    ports,
    audio: measured.value,
    name: fragmentNameOfFile(file.name),
    metadata: metadataOfImportedFile({ fileName: file.name, tags: readFileTags(measured.value.data) }),
  })
  const at = ports.now()
  const tags = packTagsOf(file)
  const fact: Fact = { type: 'fragment_imported', at, fragment: entry, fileName: file.name, tags }
  await ports.store.appendFact(fact)
  return { type: 'imported', fact, fragment: { ...entry, origin: { type: 'imported', fileName: file.name }, addedAt: at, tags } }
}

const packTagsOf = ({ folder }: FileToImport): readonly TagName[] => {
  const tag = folder === undefined ? undefined : packTagOf(folder)
  return tag === undefined ? [] : [tag]
}

const mimeFormats: Readonly<Record<string, AudioFormat>> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/vnd.wave': 'wav',
}

/** MP3 or WAV, by MIME type or else by extension; undefined for anything else. */
export const audioFormatOfFile = ({ name, type }: Pick<FileToImport, 'name' | 'type'>): AudioFormat | undefined => {
  const byType = mimeFormats[type.toLowerCase()]
  if (byType !== undefined) return byType
  const extension = /\.([a-z\d]+)$/i.exec(name)?.[1]?.toLowerCase()
  return extension === 'mp3' || extension === 'wav' ? extension : undefined
}
