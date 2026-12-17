// The demo pack in the project: its loops synthesised into the library, and a
// first song composed from them. What a first visit starts from, with no file
// and no key. The loops come in once: asking again adds only the missing ones.

import { synthesizeDemoLoop } from '../adapters/audio/demoSynth.ts'
import {
  composeSong,
  type Complexity,
  type ComposeProblem,
  type Composition,
} from '../domain/compose.ts'
import { demoLoops, demoMetadataOf, demoStartGenre, type DemoLoop } from '../domain/demoPack.ts'
import { recordFact, type Fact, type Project } from '../domain/facts.ts'
import type { Fragment } from '../domain/fragment.ts'
import type { Seed } from '../domain/random.ts'
import { ok, type Result } from '../domain/result.ts'
import type { AppPorts } from './ports.ts'
import { factsToReplaceSong } from './replaceSong.ts'

export type AddDemoPackInput = { readonly ports: AppPorts; readonly library: readonly Fragment[] }

/** The facts recorded: one per loop that was not in the library yet. */
export const addDemoPack = async ({ ports, library }: AddDemoPackInput): Promise<readonly Fact[]> => {
  const facts = await factsToAddDemoPack({ ports, library })
  await ports.store.appendFacts(facts)
  return facts
}

/** True while a loop of the pack is not in the library. */
export const lacksDemoLoops = (library: readonly Fragment[]): boolean => missingDemoLoops(library).length > 0

export type ComposeFromDemoPackInput = {
  readonly ports: AppPorts
  readonly project: Project
  readonly complexity: Complexity
  readonly seed: Seed
}

export type DemoStart = { readonly facts: readonly Fact[]; readonly composition: Composition }

/**
 * The pack added and a song composed from its starting genre in place of the
 * current one, recorded as one change: the library and the grid arrive
 * together, or nothing does.
 */
export const composeFromDemoPack = async ({
  ports,
  project,
  complexity,
  seed,
}: ComposeFromDemoPackInput): Promise<Result<DemoStart, ComposeProblem>> => {
  const added = await factsToAddDemoPack({ ports, library: project.library })
  const { library } = added.reduce((folded, fact) => recordFact({ project: folded, fact }), project)
  const composed = composeSong({ library, filter: { genre: demoStartGenre }, complexity, seed })
  if (composed.type === 'failed') return composed
  const facts = [...added, ...factsToReplaceSong({ ports, song: project.song, next: composed.value.grid, seed })]
  await ports.store.appendFacts(facts)
  return ok({ facts, composition: composed.value })
}

// --- one level down ------------------------------------------------------------------------------

const missingDemoLoops = (library: readonly Fragment[]): readonly DemoLoop[] =>
  demoLoops.filter((loop) => !library.some(({ id }) => id === loop.id))

/** The audio of the missing loops is stored; their facts are left to the caller to record. */
const factsToAddDemoPack = async ({ ports, library }: AddDemoPackInput): Promise<readonly Fact[]> => {
  const at = ports.now()
  const facts: Fact[] = []
  // One at a time: each loop is a few hundred kilobytes to synthesise, decode and store.
  for (const loop of missingDemoLoops(library)) facts.push(await factOfStoredDemoLoop({ ports, loop, at }))
  return facts
}

type StoreDemoLoopInput = { readonly ports: AppPorts; readonly loop: DemoLoop; readonly at: string }

const factOfStoredDemoLoop = async ({ ports, loop, at }: StoreDemoLoopInput): Promise<Fact> => {
  const stored = { id: loop.id, audio: synthesizeDemoLoop(loop) }
  const measure = await ports.measureAudio(stored)
  // The pack is written here: a loop that does not sound is a bug, not a case to handle.
  if (measure.type !== 'audible') throw new Error(`The demo loop ${loop.name} cannot be used (${measure.type}).`)
  await ports.store.putAudio(stored)
  return {
    type: 'demo_loop_added',
    at,
    fragment: {
      id: loop.id,
      name: loop.name,
      audio: { id: loop.id, format: stored.audio.format, audibleSeconds: measure.seconds },
      metadata: demoMetadataOf(loop),
    },
    tags: loop.tags,
  }
}
