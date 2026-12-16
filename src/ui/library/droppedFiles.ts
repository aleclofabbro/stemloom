// What a drop on the library brings: files, and folders read through to the
// files inside them, each of those with the name of the folder dropped. The
// entries are taken while the drop is handled; after it, the browser forgets
// them.

import type { FileToImport } from '../../app/importFiles.ts'

/** The files and folders of a drop, read at once: call it in the drop handler itself. */
export const entriesDropped = (data: DataTransfer | null): readonly FileSystemEntry[] =>
  [...(data?.items ?? [])].flatMap((item) => {
    const entry = item.kind === 'file' ? item.webkitGetAsEntry() : null
    return entry === null ? [] : [entry]
  })

/** Every file dropped, those of folders and their subfolders with the name of the folder dropped. */
export const filesOfEntries = async (entries: readonly FileSystemEntry[]): Promise<readonly FileToImport[]> =>
  (await Promise.all(entries.map((entry) => filesUnder({ entry, folder: entry.isDirectory ? entry.name : undefined })))).flat()

// --- one level down ------------------------------------------------------------------------

type FilesUnderInput = { readonly entry: FileSystemEntry; readonly folder: string | undefined }

const filesUnder = async ({ entry, folder }: FilesUnderInput): Promise<readonly FileToImport[]> => {
  if (isFile(entry)) {
    const file = await fileOf(entry)
    return [folder === undefined ? file : { name: file.name, type: file.type, arrayBuffer: () => file.arrayBuffer(), folder }]
  }
  if (!isDirectory(entry)) return []
  const children = await childrenOf(entry)
  return (await Promise.all(children.map((child) => filesUnder({ entry: child, folder })))).flat()
}

const isFile = (entry: FileSystemEntry): entry is FileSystemFileEntry => entry.isFile

const isDirectory = (entry: FileSystemEntry): entry is FileSystemDirectoryEntry => entry.isDirectory

const fileOf = (entry: FileSystemFileEntry): Promise<File> =>
  new Promise((resolve, reject) => {
    entry.file(resolve, reject)
  })

// A reader gives the entries a batch at a time, until a batch comes back empty.
const childrenOf = async (directory: FileSystemDirectoryEntry): Promise<readonly FileSystemEntry[]> => {
  const reader = directory.createReader()
  const batch = (): Promise<readonly FileSystemEntry[]> =>
    new Promise((resolve, reject) => {
      reader.readEntries(resolve, reject)
    })
  const all: FileSystemEntry[] = []
  for (let next = await batch(); next.length > 0; next = await batch()) all.push(...next)
  return all
}
