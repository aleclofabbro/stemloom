// The stem separation reply is a zip with one audio file per stem. The file
// names are not documented: the stem takes the name of its file.

import { unzipSync } from 'fflate'
import { tryit } from 'radashi'
import type { AudioFormat, Stem } from '../../domain/generation.ts'
import { failed, ok, type Result } from '../../domain/result.ts'

export type ZipProblem = { readonly type: 'unreadable_zip'; readonly message: string }

export const readStemsZip = (zip: Uint8Array): Result<readonly Stem[], ZipProblem> => {
  const [error, files] = tryit(unzipSync)(zip)
  if (error !== undefined) return failed({ type: 'unreadable_zip', message: `Not a zip: ${error.message}` })
  const stems = Object.entries(files).flatMap(([path, bytes]) => stemOfEntry({ path, bytes }))
  return stems.length > 0
    ? ok(stems)
    : failed({ type: 'unreadable_zip', message: 'The zip holds no audio file.' })
}

type ZipEntry = { readonly path: string; readonly bytes: Uint8Array }

const stemOfEntry = ({ path, bytes }: ZipEntry): readonly Stem[] => {
  const fileName = path.split('/').at(-1) ?? ''
  const format = audioFormatOf(fileName)
  const isMetadata = path.startsWith('__MACOSX/') || fileName.startsWith('.')
  if (format === undefined || isMetadata || bytes.length === 0) return []
  return [{ name: baseName(fileName), audio: { format, bytes } }]
}

const audioFormatOf = (fileName: string): AudioFormat | undefined => {
  const extension = fileName.split('.').at(-1)?.toLowerCase()
  if (extension === 'mp3') return 'mp3'
  if (extension === 'wav') return 'wav'
  return undefined
}

const baseName = (fileName: string): string => fileName.replace(/\.[^.]+$/, '')
