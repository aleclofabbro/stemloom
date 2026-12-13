// The brief forms as typed, and the briefs they mean. Number fields arrive as
// text: blank means "not said", which the plan then leaves unknown.

import type { LoopBrief, SectionBrief } from '../../domain/brief.ts'
import { sectionBriefSeconds } from '../../domain/brief.ts'
import { allKeys } from '../../domain/key.ts'
import { keyOfName } from '../format.ts'

export type SectionForm = {
  readonly style: string
  readonly instruments: string
  readonly mood: string
  readonly bpm: string
  /** A short key name, "Am"; empty for no key. */
  readonly key: string
  readonly seconds: string
  readonly vocals: boolean
  readonly language: string
  readonly lyrics: string
}

export const initialSectionForm: SectionForm = {
  style: '',
  instruments: '',
  mood: '',
  bpm: '90',
  key: '',
  seconds: String(sectionBriefSeconds.default),
  vocals: false,
  language: 'English',
  lyrics: '',
}

export type LoopForm = {
  readonly description: string
  readonly bpm: string
  readonly key: string
  readonly bars: string
}

export const initialLoopForm: LoopForm = { description: '', bpm: '90', key: '', bars: '4' }

export const sectionBriefOf = (form: SectionForm): SectionBrief => ({
  style: form.style,
  instruments: form.instruments,
  mood: form.mood,
  bpm: optionalNumber(form.bpm),
  key: keyOfName({ name: form.key, keys: allKeys }),
  seconds: Number(form.seconds),
  voice: form.vocals ? { type: 'vocals', language: form.language, lyrics: form.lyrics } : { type: 'instrumental' },
})

export const loopBriefOf = (form: LoopForm): LoopBrief => ({
  description: form.description,
  bpm: optionalNumber(form.bpm) ?? Number.NaN,
  key: keyOfName({ name: form.key, keys: allKeys }),
  bars: Number(form.bars),
})

const optionalNumber = (text: string): number | undefined => (text.trim() === '' ? undefined : Number(text))
