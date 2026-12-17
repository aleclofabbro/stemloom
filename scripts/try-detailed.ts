// One short real call to POST /v1/music/detailed, to see the shape of its
// reply and what it costs: a 10 s instrumental section. The credits are read
// before and after, if the key may read the subscription. The raw reply, its
// parts and the headers go to tmp/ (git-ignored).
//
//   node --env-file=.env scripts/try-detailed.ts
//
// Spends credits. Reads ELEVENLABS_API_KEY from the environment and never prints it.

import { mkdir, writeFile } from 'node:fs/promises'

const outputDir = new URL('../tmp/detailed/', import.meta.url)
const baseUrl = 'https://api.elevenlabs.io'

const main = async (): Promise<number> => {
  const apiKey = process.env['ELEVENLABS_API_KEY']?.trim() ?? ''
  if (apiKey === '') {
    console.error('ELEVENLABS_API_KEY is missing.')
    return 1
  }
  await mkdir(outputDir, { recursive: true })
  const before = await credits(apiKey)
  console.log('credits before:', before)

  const started = Date.now()
  const response = await fetch(`${baseUrl}/v1/music/detailed?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      prompt:
        'Warm instrumental lo-fi hip hop groove at 90 BPM in A minor: dusty swung drums, round electric bass, ' +
        'mellow Rhodes chords. Steady and loopable, no intro, no fade.',
      music_length_ms: 10_000,
      model_id: 'music_v2_5',
      force_instrumental: true,
    }),
  })
  const body = new Uint8Array(await response.arrayBuffer())
  const seconds = (Date.now() - started) / 1000
  const headers: Record<string, string> = {}
  response.headers.forEach((value, name) => {
    if (name !== 'set-cookie') headers[name] = value
  })
  console.log(`${String(response.status)} in ${seconds.toFixed(1)} s, ${String(body.length)} bytes`)
  console.log(headers)
  await writeFile(new URL('headers.json', outputDir), JSON.stringify({ status: response.status, seconds, headers }, null, 2))
  await writeFile(new URL('reply.bin', outputDir), body)
  if (response.ok) await saveParts({ body, contentType: response.headers.get('content-type') ?? '' })
  else console.log(new TextDecoder().decode(body).slice(0, 2000))

  const after = await credits(apiKey)
  console.log('credits after:', after)
  if (typeof before === 'number' && typeof after === 'number') console.log('spent:', after - before)
  return response.ok ? 0 : 1
}

// character_count of the subscription: the credits used in this period.
const credits = async (apiKey: string): Promise<number | string> => {
  const response = await fetch(`${baseUrl}/v1/user/subscription`, { headers: { 'xi-api-key': apiKey } })
  if (!response.ok) return `HTTP ${String(response.status)}: ${(await response.text()).slice(0, 300)}`
  const json = (await response.json()) as Record<string, unknown>
  const count = json['character_count']
  return typeof count === 'number' ? count : `no character_count: ${Object.keys(json).join(', ')}`
}

type SavePartsInput = { readonly body: Uint8Array; readonly contentType: string }

// Splits a multipart reply on its boundary; anything else is kept whole.
const saveParts = async ({ body, contentType }: SavePartsInput): Promise<void> => {
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1]
  if (boundary === undefined) {
    console.log('not multipart; first bytes:', new TextDecoder().decode(body.slice(0, 600)))
    return
  }
  const text = Buffer.from(body).toString('latin1')
  const parts = text.split(`--${boundary}`).slice(1, -1)
  for (const [index, part] of parts.entries()) {
    const split = part.indexOf('\r\n\r\n')
    const head = part.slice(0, split).trim()
    const content = Buffer.from(part.slice(split + 4).replace(/\r\n$/, ''), 'latin1')
    console.log(`\n# part ${String(index)}\n${head}\n${String(content.length)} bytes`)
    const isJson = /json/i.test(head)
    await writeFile(new URL(`part-${String(index)}.${isJson ? 'json' : 'bin'}`, outputDir), content)
    if (isJson) console.log(content.toString('utf8'))
  }
}

process.exitCode = await main()
