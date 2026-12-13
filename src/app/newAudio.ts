// New audio entering the project: measured, stored under a fresh id, and
// described as a fragment entry. Shared by import and generation.

import type { FragmentEntry } from '../domain/facts.ts'
import type { FragmentMetadata } from '../domain/fragment.ts'
import type { AudioData } from '../domain/generation.ts'
import { failed, ok, type Result } from '../domain/result.ts'
import type { AppPorts } from './ports.ts'

/** Why new audio was not kept. */
export type AudioRefusal = { readonly type: 'silent' } | { readonly type: 'undecodable'; readonly message: string }

export type StoreNewAudioInput = {
  readonly ports: AppPorts
  readonly audio: AudioData
  readonly name: string
  readonly metadata: FragmentMetadata
}

export const storeNewAudio = async ({
  ports,
  audio,
  name,
  metadata,
}: StoreNewAudioInput): Promise<Result<FragmentEntry, AudioRefusal>> => {
  const audioId = ports.newId()
  const measure = await ports.measureAudio({ id: audioId, audio })
  if (measure.type !== 'audible') return failed(measure)
  await ports.store.putAudio({ id: audioId, audio })
  return ok({
    id: ports.newId(),
    name,
    audio: { id: audioId, format: audio.format, audibleSeconds: measure.seconds },
    metadata,
  })
}
