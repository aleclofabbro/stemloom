// Composing as the grid area holds it: the panel's fields, the song they last
// made, and what replaces the grid in view: the song, or the nested section
// the view is in, which is composed on its own to fit the cell that holds it.
// A composition goes straight in while the grid holds no cell yet or is still
// the one last composed; over work made by hand it waits for a yes. The seed
// shown is always that of the song in place: a composition that is not
// confirmed leaves it as it was. Seed and song composed are facts of the
// project: after a reload, Reshuffle goes on from them.

import { useEffect, useState } from 'preact/hooks'
import { isEqual } from 'radashi'
import { addDemoPack, composeFromDemoPack } from '../../app/demoPack.ts'
import { replaceSong } from '../../app/replaceSong.ts'
import {
  composeSong,
  defaultComplexity,
  type Composition,
  type ComposeProblem,
  type FragmentSupply,
} from '../../domain/compose.ts'
import { demoStartGenre } from '../../domain/demoPack.ts'
import { blankGrid, emptyGrid, gridAt, isEmptyGrid, type Grid, type GridPath, type SectionParams } from '../../domain/grid.ts'
import { searchLibrary } from '../../domain/library.ts'
import { nextSeed, type Seed } from '../../domain/random.ts'
import { explainDemoStart } from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import { noNotice, type Notice } from '../shell/notice.ts'
import { complexityOf, compositionFilterOf, demoStartSeed, initialComposeForm, type ComposeForm } from './composeForm.ts'

export type ComposeState =
  | { readonly type: 'idle' }
  | { readonly type: 'failed'; readonly problem: ComposeProblem }
  /** The song holds work of its own: the composition and its seed wait for a yes. */
  | { readonly type: 'confirming'; readonly composition: Composition; readonly seed: Seed }
  | { readonly type: 'applying' }

export type Composer = {
  readonly form: ComposeForm
  readonly state: ComposeState
  /** A field was changed since the song in place was composed: it applies from the next press. */
  readonly changed: boolean
  /** The library holds nothing to compose from. */
  readonly libraryIsEmpty: boolean
  /** How many fragments of the library pass the filters. */
  readonly matching: number
  /** Whether the song in place had enough of them not to repeat any. */
  readonly supply: FragmentSupply
  readonly change: (form: ComposeForm) => void
  /** A song from the seed in the form. */
  readonly compose: () => void
  /** A song from the seed after it. */
  readonly reshuffle: () => void
  readonly confirm: () => void
  readonly cancel: () => void
  /** The demo loops into the library, and a first song composed from them. */
  readonly startFromDemo: () => void
  /** The demo loops into the library, and nothing else. */
  readonly addDemoLoops: () => void
  /** One track and one section, to fill by hand. */
  readonly startBlank: () => void
}

export type UseComposerInput = {
  readonly session: ProjectSession
  /** The grid in view, which a composition replaces: empty for the song, else the way to a nested section. */
  readonly path: GridPath
  /** For a nested section, the section its cell is in. */
  readonly enclosing: SectionParams | undefined
  /** After the grid was replaced. */
  readonly onComposed: () => void
  readonly onNotice: (notice: Notice) => void
}

export const useComposer = ({ session, path, enclosing, onComposed, onNotice }: UseComposerInput): Composer => {
  const { ports, project } = session
  const { library, song, composed } = project
  const inView = gridAt({ grid: song, path }) ?? song
  // The seed of the song in place, kept in the project across reloads.
  const [form, setForm] = useState(() => ({ ...initialComposeForm, seed: composed?.seed ?? initialComposeForm.seed }))
  const [state, setState] = useState<ComposeState>({ type: 'idle' })
  const [changed, setChanged] = useState(false)
  // The grid last composed here: replacing it again loses nothing made by hand.
  const lastComposed = composed !== undefined && isEqual(composed.path, path) ? composed.grid : emptyGrid
  // Whether the last song had to repeat fragments: said beside the seed, not as a notice at every reshuffle.
  const [supply, setSupply] = useState<FragmentSupply>({ type: 'enough' })
  const filter = compositionFilterOf(form)
  // A problem with the library ("nothing matches") is answered by fragments coming in, or going.
  useEffect(() => {
    setState((current) => (current.type === 'failed' ? { type: 'idle' } : current))
  }, [library.length])

  const put = async ({ grid, seed }: { readonly grid: Grid; readonly seed: Seed | undefined }) => {
    setState({ type: 'applying' })
    session.record(await replaceSong({ ports, song, path, next: grid, seed }))
    if (seed !== undefined) setForm((current) => ({ ...current, seed }))
    setChanged(false)
    setState({ type: 'idle' })
  }

  const apply = async ({ composition, seed }: { readonly composition: Composition; readonly seed: Seed }) => {
    await put({ grid: composition.grid, seed })
    setSupply(composition.supply)
    // What an earlier notice said of the song no longer holds.
    onNotice(noNotice)
    onComposed()
  }

  const composeFrom = (seed: Seed) => {
    const outcome = composeSong({ library, filter, complexity: complexityOf(form), seed, enclosing })
    if (outcome.type === 'failed') setState({ type: 'failed', problem: outcome.error })
    else if (holdsNoCell(inView) || isEqual(inView, lastComposed)) void apply({ composition: outcome.value, seed })
    else setState({ type: 'confirming', composition: outcome.value, seed })
  }

  const startFromDemo = async () => {
    setState({ type: 'applying' })
    const start = await composeFromDemoPack({ ports, project, complexity: defaultComplexity, seed: demoStartSeed })
    if (start.type === 'failed') {
      setState({ type: 'failed', problem: start.error })
      return
    }
    session.record(start.value.facts)
    setChanged(false)
    setSupply(start.value.composition.supply)
    setForm({ ...initialComposeForm, genre: demoStartGenre, seed: demoStartSeed })
    setState({ type: 'idle' })
    onNotice({ type: 'info', text: explainDemoStart(start.value.composition.grid) })
    onComposed()
  }

  return {
    form,
    state,
    changed,
    libraryIsEmpty: library.length === 0,
    matching: searchLibrary({ fragments: library, filter }).length,
    supply,
    change: (next) => {
      setForm(next)
      // The seed is said where it is typed, and "Use seed" composes from it.
      if (next.seed === form.seed) setChanged(true)
      if (state.type !== 'applying') setState({ type: 'idle' })
    },
    compose: () => {
      composeFrom(form.seed)
    },
    reshuffle: () => {
      composeFrom(nextSeed(form.seed))
    },
    confirm: () => {
      if (state.type === 'confirming') void apply(state)
    },
    cancel: () => {
      if (state.type === 'confirming') setState({ type: 'idle' })
    },
    startFromDemo: () => {
      void startFromDemo()
    },
    addDemoLoops: () => {
      void addDemoPack({ ports, library }).then(session.record)
    },
    startBlank: () => {
      void put({ grid: blankGrid({ newId: ports.newId }), seed: undefined })
    },
  }
}

// Tracks and sections alone hold nothing a composition would lose.
const holdsNoCell = (grid: Grid): boolean =>
  isEmptyGrid(grid) || grid.sections.every(({ cells }) => Object.keys(cells).length === 0)
