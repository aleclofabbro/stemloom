// Importing audio files into the library, as dropped or picked: each file is
// kept or left out with its reason, and one does not stop the others.

import type { Fact } from '../domain/facts.ts'
import { fragmentNameOfFile, metadataFromFileName } from '../domain/fileName.ts'
import type { AudioFormat } from '../domain/generation.ts'
import { storeNewAudio, type AudioRefusal } from './newAudio.ts'
import type { AppPorts } from './ports.ts'

/** The part of a browser File the import reads. */
export type FileToImport = {
  readonly name: string
  /** MIME type, possibly empty. */
  readonly type: string
  readonly arrayBuffer: () => Promise<ArrayBuffer>
}

export type SkipReason = { readonly type: 'not_mp3_or_wav' } | AudioRefusal

export type SkippedFile = { readonly fileName: string; readonly reason: SkipReason }

export type ImportOutcome = { readonly facts: readonly Fact[]; readonly skipped: readonly SkippedFile[] }

export type ImportAudioFilesInput = { readonly ports: AppPorts; readonly files: readonly FileToImport[] }

export const importAudioFiles = async ({ ports, files }: ImportAudioFilesInput): Promise<ImportOutcome> => {
  let outcome: ImportOutcome = { facts: [], skipped: [] }
  // One at a time: facts are appended in the order the files came.
  for (const file of files) {
    const imported = await importAudioFile({ ports, file })
    outcome =
      imported.type === 'imported'
        ? { ...outcome, facts: [...outcome.facts, imported.fact] }
        : { ...outcome, skipped: [...outcome.skipped, { fileName: file.name, reason: imported.reason }] }
  }
  return outcome
}

type FileOutcome = { readonly type: 'imported'; readonly fact: Fact } | { readonly type: 'skipped'; readonly reason: SkipReason }

type ImportAudioFileInput = { readonly ports: AppPorts; readonly file: FileToImport }

const importAudioFile = async ({ ports, file }: ImportAudioFileInput): Promise<FileOutcome> => {
  const format = audioFormatOfFile(file)
  if (format === undefined) return { type: 'skipped', reason: { type: 'not_mp3_or_wav' } }
  const entry = await storeNewAudio({
    ports,
    audio: { format, bytes: new Uint8Array(await file.arrayBuffer()) },
    name: fragmentNameOfFile(file.name),
    metadata: metadataFromFileName(file.name),
  })
  if (entry.type === 'failed') return { type: 'skipped', reason: entry.error }
  const fact: Fact = { type: 'fragment_imported', at: ports.now(), fragment: entry.value, fileName: file.name }
  await ports.store.appendFact(fact)
  return { type: 'imported', fact }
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
