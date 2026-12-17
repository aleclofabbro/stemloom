// Reading a multipart reply (multipart/mixed, multipart/form-data) into its
// parts, byte for byte: the audio of a part stays the bytes it was. The
// boundary comes from the Content-Type header, which a browser can read.

export type Part = {
  /** Lower-case header names. */
  readonly headers: Readonly<Record<string, string>>
  readonly body: Uint8Array
}

/** The boundary a Content-Type names, as in `multipart/mixed; boundary=----abc`; undefined if it names none. */
export const boundaryOf = (contentType: string | null): string | undefined => {
  if (contentType === null || !/^\s*multipart\//i.test(contentType)) return undefined
  const boundary = /;\s*boundary=(?:"([^"]+)"|([^\s;]+))/i.exec(contentType)
  return boundary?.[1] ?? boundary?.[2]
}

export type ReadPartsInput = { readonly body: Uint8Array; readonly boundary: string }

/** The parts between the delimiters, in order; none when the body has no delimiter. */
export const readParts = ({ body, boundary }: ReadPartsInput): readonly Part[] => {
  const delimiter = asciiBytes(`--${boundary}`)
  const parts: Part[] = []
  let at = indexOf({ bytes: body, pattern: delimiter, from: 0 })
  while (at !== -1) {
    const afterDelimiter = at + delimiter.length
    // "--" after a delimiter closes the body.
    if (body[afterDelimiter] === dash && body[afterDelimiter + 1] === dash) break
    const next = indexOf({ bytes: body, pattern: delimiter, from: afterDelimiter })
    if (next === -1) break
    const part = partOf(body.subarray(skipLineEnd({ bytes: body, at: afterDelimiter }), withoutLineEnd({ bytes: body, end: next })))
    if (part !== undefined) parts.push(part)
    at = next
  }
  return parts
}

const dash = 0x2d
const carriageReturn = 0x0d
const lineFeed = 0x0a
const headerEnd = Uint8Array.of(carriageReturn, lineFeed, carriageReturn, lineFeed)

// Headers, a blank line, the body.
const partOf = (bytes: Uint8Array): Part | undefined => {
  const blank = indexOf({ bytes, pattern: headerEnd, from: 0 })
  if (blank === -1) return undefined
  const headers = Object.fromEntries(
    new TextDecoder()
      .decode(bytes.subarray(0, blank))
      .split('\r\n')
      .flatMap((line) => {
        const colon = line.indexOf(':')
        return colon === -1 ? [] : [[line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()] as const]
      }),
  )
  return { headers, body: bytes.subarray(blank + headerEnd.length) }
}

type LineEndInput = { readonly bytes: Uint8Array; readonly at: number }

// The line end after a delimiter (and any blank before it).
const skipLineEnd = ({ bytes, at }: LineEndInput): number => {
  let next = at
  while (bytes[next] === 0x20 || bytes[next] === 0x09) next += 1
  if (bytes[next] === carriageReturn) next += 1
  if (bytes[next] === lineFeed) next += 1
  return next
}

// The line end before a delimiter belongs to the delimiter, not to the body.
const withoutLineEnd = ({ bytes, end }: { readonly bytes: Uint8Array; readonly end: number }): number => {
  let last = end
  if (bytes[last - 1] === lineFeed) last -= 1
  if (bytes[last - 1] === carriageReturn) last -= 1
  return last
}

type IndexOfInput = { readonly bytes: Uint8Array; readonly pattern: Uint8Array; readonly from: number }

const indexOf = ({ bytes, pattern, from }: IndexOfInput): number => {
  const [first] = pattern
  for (let at = bytes.indexOf(first ?? 0, from); at !== -1 && at + pattern.length <= bytes.length; at = bytes.indexOf(first ?? 0, at + 1)) {
    if (pattern.every((byte, index) => bytes[at + index] === byte)) return at
  }
  return -1
}

const asciiBytes = (text: string): Uint8Array => Uint8Array.from({ length: text.length }, (_, index) => text.charCodeAt(index))
