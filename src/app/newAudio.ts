// New audio entering the project: measured, stored under a fresh id, and
// described as a fragment entry. Shared by import and generation.

import type { FragmentEntry } from '../domain/facts.ts'
import type { AudioId, FragmentMetadata } from '../domain/fragment.ts'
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
  const measured = await measureNewAudio({ ports, audio })
  return measured.type === 'failed' ? measured : ok(await keepNewAudio({ ports, audio: measured.value, name, metadata }))
}

/** New audio under the id it will be stored with, and how long it sounds. */
export type MeasuredAudio = { readonly id: AudioId; readonly data: AudioData; readonly audibleSeconds: number }

export type MeasureNewAudioInput = { readonly ports: AppPorts; readonly audio: AudioData }

/** Measured, not stored yet: the caller may still leave it out. */
export const measureNewAudio = async ({ ports, audio }: MeasureNewAudioInput): Promise<Result<MeasuredAudio, AudioRefusal>> => {
  const id = ports.newId()
  const measure = await ports.measureAudio({ id, audio })
  return measure.type === 'audible' ? ok({ id, data: audio, audibleSeconds: measure.seconds }) : failed(measure)
}

export type KeepNewAudioInput = Omit<StoreNewAudioInput, 'audio'> & { readonly audio: MeasuredAudio }

/** Stored, and described as a fragment entry. */
export const keepNewAudio = async ({ ports, audio, name, metadata }: KeepNewAudioInput): Promise<FragmentEntry> => {
  await ports.store.putAudio({ id: audio.id, audio: audio.data })
  return {
    id: ports.newId(),
    name,
    audio: { id: audio.id, format: audio.data.format, audibleSeconds: audio.audibleSeconds },
    metadata,
  }
}
