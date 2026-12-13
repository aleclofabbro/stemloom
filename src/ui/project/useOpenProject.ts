// Opening the project kept in this browser: the IndexedDB store, the facts
// folded into the project, and the ports the use cases run on. Every action
// persists its facts first, then records them here.

import { useEffect, useMemo, useState } from 'preact/hooks'
import { tryit } from 'radashi'
import { createBrowserClips, type BrowserClips } from '../../adapters/audio/browserClips.ts'
import { openProjectStore, type ProjectStore } from '../../adapters/storage/indexedDbStore.ts'
import type { AppPorts } from '../../app/ports.ts'
import { foldFacts, recordFact, type Fact, type Project } from '../../domain/facts.ts'

export type ProjectSession = {
  readonly project: Project
  readonly store: ProjectStore
  readonly clips: BrowserClips
  readonly ports: AppPorts
  /** Folds facts already persisted by a use case into the project. */
  readonly record: (facts: readonly Fact[]) => void
  /** After the whole project was replaced by an imported one. */
  readonly replace: (facts: readonly Fact[]) => void
}

export type Opening =
  | { readonly type: 'opening' }
  | { readonly type: 'open'; readonly session: ProjectSession }
  | { readonly type: 'unavailable'; readonly message: string }

type Opened = { readonly store: ProjectStore; readonly clips: BrowserClips; readonly facts: readonly Fact[] }

type OpenState =
  | { readonly type: 'opening' }
  | { readonly type: 'opened'; readonly opened: Opened }
  | { readonly type: 'unavailable'; readonly message: string }

export const useOpenProject = (): Opening => {
  const [state, setState] = useState<OpenState>({ type: 'opening' })
  const [project, setProject] = useState<Project | undefined>(undefined)
  useEffect(() => {
    void openInBrowser().then((opening) => {
      setState(opening)
      if (opening.type === 'opened') setProject(foldFacts(opening.opened.facts))
    })
  }, [])
  const session = useMemo(
    () => (state.type === 'opened' && project !== undefined ? sessionOf({ opened: state.opened, project, setProject }) : undefined),
    [state, project],
  )
  if (state.type === 'unavailable') return state
  return session === undefined ? { type: 'opening' } : { type: 'open', session }
}

type SessionOfInput = {
  readonly opened: Opened
  readonly project: Project
  readonly setProject: (update: (project: Project | undefined) => Project) => void
}

const sessionOf = ({ opened: { store, clips }, project, setProject }: SessionOfInput): ProjectSession => ({
  project,
  store,
  clips,
  ports: {
    store,
    measureAudio: clips.measureAudio,
    newId: () => crypto.randomUUID(),
    now: () => new Date().toISOString(),
  },
  record: (facts) => {
    setProject((current) => facts.reduce((folded, fact) => recordFact({ project: folded, fact }), current ?? foldFacts([])))
  },
  replace: (facts) => {
    clips.forgetAll()
    setProject(() => foldFacts(facts))
  },
})

const openInBrowser = async (): Promise<OpenState> => {
  const [error, opened] = await tryit(async (): Promise<Opened> => {
    const store = await openProjectStore({ indexedDB })
    return { store, clips: createBrowserClips({ readAudio: store.readAudio }), facts: await store.readFacts() }
  })()
  return error === undefined
    ? { type: 'opened', opened }
    : { type: 'unavailable', message: `This browser cannot keep the project: ${error.message}` }
}
