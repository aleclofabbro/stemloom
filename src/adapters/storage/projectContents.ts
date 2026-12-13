// What a saved project is made of: its facts and the audio they refer to.

import type { Fact } from '../../domain/facts.ts'
import type { AudioId } from '../../domain/fragment.ts'
import type { AudioData } from '../../domain/generation.ts'

export type StoredAudio = { readonly id: AudioId; readonly audio: AudioData }

/** What is exported, imported, or put in place of the project in the browser. */
export type ProjectContents = { readonly facts: readonly Fact[]; readonly audio: readonly StoredAudio[] }
