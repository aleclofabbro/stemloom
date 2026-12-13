// Offering bytes as a download, from a blob: URL that lives only for the click.

export type SaveFileInput = {
  readonly bytes: Uint8Array
  readonly name: string
  /** MIME type, such as "audio/wav". */
  readonly type: string
}

export const saveFile = ({ bytes, name, type }: SaveFileInput): void => {
  // A copy: Blob wants bytes on a plain ArrayBuffer.
  const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 0)
}
