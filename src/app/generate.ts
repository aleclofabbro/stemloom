// Generating into the library through the generation port: a section or a loop
// from a planned brief, or the stems of a fragment. A section comes with what
// the generator says of it. One request, one variant:
// every call is paid by the minute.

import type { GenerationPlan } from '../domain/brief.ts'
import type { Fact, FragmentEntry, StemEntry } from '../domain/facts.ts'
import { stemMetadataOf, type Fragment } from '../domain/fragment.ts'
import type {
  AudioData,
  ComposeSectionRequest,
  GenerateLoopRequest,
  GenerationError,
  GenerationPort,
  Stem,
  StemVariant,
} from '../domain/generation.ts'
import { failed, ok, type Result } from '../domain/result.ts'
import { storeNewAudio, type AudioRefusal } from './newAudio.ts'
import type { AppPorts } from './ports.ts'

/** Generation failures, plus generated audio the browser could not use. */
export type RequestError =
  | GenerationError
  | { readonly type: 'unusable_audio'; readonly reason: 'silent' | 'undecodable'; readonly message: string }

type GenerateInput<R> = {
  readonly ports: AppPorts
  readonly generation: GenerationPort
  readonly plan: GenerationPlan<R>
}

export const generateSection = async ({
  ports,
  generation,
  plan,
}: GenerateInput<ComposeSectionRequest>): Promise<Result<readonly Fact[], RequestError>> => {
  const reply = await generation.composeSection(plan.request)
  if (reply.type === 'failed') return reply
  const { audio, description } = reply.value
  const entry = await storeNewAudio({ ports, audio, name: plan.name, metadata: plan.metadata })
  if (entry.type === 'failed') return failed(unusableAudio(entry.error))
  const at = ports.now()
  // What the generator said is recorded with the section, at the same moment.
  const facts: readonly Fact[] = [
    { type: 'section_generated', at, fragment: entry.value, prompt: plan.request.prompt },
    ...(description === undefined ? [] : [{ type: 'fragment_api_described', at, fragmentId: entry.value.id, ...description } as const]),
  ]
  await ports.store.appendFacts(facts)
  return ok(facts)
}

export const generateLoop = async ({
  ports,
  generation,
  plan,
}: GenerateInput<GenerateLoopRequest>): Promise<Result<Fact, RequestError>> => {
  const reply = await generation.generateLoop(plan.request)
  if (reply.type === 'failed') return reply
  return recordGenerated({
    ports,
    plan,
    audio: reply.value,
    factOf: (fragment) => ({ type: 'loop_generated', at: ports.now(), fragment, brief: plan.request.description }),
  })
}

/** The stems that came back; silent ones (vocals of an instrumental) are left out by name. */
export type StemsOutcome = { readonly fact: Fact; readonly silentStems: readonly string[] }

export type SeparateStemsInput = {
  readonly ports: AppPorts
  readonly generation: GenerationPort
  readonly parent: Fragment
  /** Vocals and instrumental, or six parts. Both run on Starter (tried 13 Dec 2026). */
  readonly variant: StemVariant
}

/** Each stem inherits the parent's metadata, declared by the parent; its instrument is the stem's name. */
export const separateStemsOf = async ({
  ports,
  generation,
  parent,
  variant,
}: SeparateStemsInput): Promise<Result<StemsOutcome, RequestError>> => {
  const audio = await ports.store.readAudio(parent.audio.id)
  if (audio === undefined) throw new Error(`The audio of fragment ${parent.id} is missing from the store.`)
  const reply = await generation.separateStems({ audio, variant })
  if (reply.type === 'failed') return reply
  const stems = await storeStems({ ports, parent, stems: reply.value })
  if (stems.type === 'failed') return stems
  const kept = stems.value.flatMap((stem) => (stem.type === 'kept' ? [stem.entry] : []))
  const fact: Fact = { type: 'stems_separated', at: ports.now(), parentId: parent.id, stems: kept }
  await ports.store.appendFact(fact)
  return ok({ fact, silentStems: stems.value.flatMap((stem) => (stem.type === 'silent' ? [stem.name] : [])) })
}

// --- one level down ---------------------------------------------------------------------

type RecordGeneratedInput = {
  readonly ports: AppPorts
  readonly plan: GenerationPlan<unknown>
  readonly audio: AudioData
  readonly factOf: (fragment: FragmentEntry) => Fact
}

const recordGenerated = async ({ ports, plan, audio, factOf }: RecordGeneratedInput): Promise<Result<Fact, RequestError>> => {
  const entry = await storeNewAudio({ ports, audio, name: plan.name, metadata: plan.metadata })
  if (entry.type === 'failed') return failed(unusableAudio(entry.error))
  const fact = factOf(entry.value)
  await ports.store.appendFact(fact)
  return ok(fact)
}

type StoredStem = { readonly type: 'kept'; readonly entry: StemEntry } | { readonly type: 'silent'; readonly name: string }

type StoreStemsInput = { readonly ports: AppPorts; readonly parent: Fragment; readonly stems: readonly Stem[] }

const storeStems = async ({ ports, parent, stems }: StoreStemsInput): Promise<Result<readonly StoredStem[], RequestError>> => {
  const stored: StoredStem[] = []
  for (const stem of stems) {
    const entry = await storeNewAudio({
      ports,
      audio: stem.audio,
      name: `${parent.name} · ${stem.name}`,
      metadata: stemMetadataOf({ parent: parent.metadata, stemName: stem.name }),
    })
    if (entry.type === 'ok') stored.push({ type: 'kept', entry: { ...entry.value, stemName: stem.name } })
    else if (entry.error.type === 'silent') stored.push({ type: 'silent', name: stem.name })
    else return failed(unusableAudio(entry.error))
  }
  return ok(stored)
}

const unusableAudio = (refusal: AudioRefusal): RequestError =>
  refusal.type === 'silent'
    ? { type: 'unusable_audio', reason: 'silent', message: 'The generated audio is silent.' }
    : { type: 'unusable_audio', reason: 'undecodable', message: refusal.message }
