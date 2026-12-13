// The one library of fragments: files dropped or picked come in here, and so
// do generated loops, sections and stems. Search and filters narrow the list.

import { useRef, useState } from 'preact/hooks'
import { separateStemsOf } from '../../app/generate.ts'
import { importAudioFiles, type ImportOutcome } from '../../app/importFiles.ts'
import { correctMetadata } from '../../app/project.ts'
import type { Fragment, FragmentId } from '../../domain/fragment.ts'
import { knownGenres } from '../../domain/genre.ts'
import { searchLibrary } from '../../domain/library.ts'
import { CreatePanel } from '../create/CreatePanel.tsx'
import { idleRequest, type RequestState } from '../create/requestState.ts'
import { needsKeyReason, type Generator } from '../generator.ts'
import { explainSkip } from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import type { Notice } from '../shell/notice.ts'
import { emptyFilterForm, genresIn, instrumentsIn, isFiltering, libraryFilterOf } from './filterForm.ts'
import { isDraggingFiles } from './fragmentDrag.ts'
import { FragmentRow, type StemsAction } from './FragmentRow.tsx'
import { GenreSuggestions } from './GenreControl.tsx'
import { LibraryFilters } from './LibraryFilters.tsx'
import { usePreview } from './usePreview.ts'

type LibraryPanelProps = {
  readonly session: ProjectSession
  readonly generator: Generator
  readonly onNotice: (notice: Notice) => void
}

/** One split at a time: the request and the fragment it is for. */
type StemsRequest = { readonly fragmentId: FragmentId | undefined; readonly state: RequestState }

export const LibraryPanel = ({ session, generator, onNotice }: LibraryPanelProps) => {
  const { library } = session.project
  const [filterForm, setFilterForm] = useState(emptyFilterForm)
  const [creating, setCreating] = useState(false)
  const [dropping, setDropping] = useState(false)
  const [importing, setImporting] = useState(false)
  const [stems, setStems] = useState<StemsRequest>({ fragmentId: undefined, state: idleRequest })
  const picker = useRef<HTMLInputElement>(null)
  const preview = usePreview({ clips: session.clips, library })
  const shown = searchLibrary({ fragments: library, filter: libraryFilterOf(filterForm) })
  const genres = genresIn(library)

  const importFiles = async (files: readonly File[]) => {
    if (files.length === 0) return
    setImporting(true)
    const outcome = await importAudioFiles({ ports: session.ports, files })
    setImporting(false)
    session.record(outcome.facts)
    onNotice(importNotice(outcome))
  }

  const separate = async (fragment: Fragment) => {
    if (generator.type !== 'ready') return
    setStems({ fragmentId: fragment.id, state: { type: 'running' } })
    const result = await separateStemsOf({ ports: session.ports, generation: generator.port, parent: fragment })
    if (result.type === 'failed') {
      setStems({ fragmentId: fragment.id, state: result })
      return
    }
    session.record([result.value.fact])
    const silent = result.value.silentStems
    const message = silent.length === 0 ? 'Stems added to the library.' : `Stems added; left out, silent: ${silent.join(', ')}.`
    setStems({ fragmentId: fragment.id, state: { type: 'done', message } })
  }

  const stemsActionOf = (fragment: Fragment): StemsAction => {
    if (fragment.origin.type === 'stem_of') return { type: 'hidden' }
    if (generator.type === 'needs_key') return { type: 'unavailable', reason: needsKeyReason }
    if (stems.state.type === 'running') return { type: 'unavailable', reason: 'Another split is running.' }
    return {
      type: 'available',
      run: () => {
        void separate(fragment)
      },
    }
  }

  return (
    <section
      class={`library${dropping ? ' is-dropping' : ''}`}
      aria-label="Library"
      onDragOver={(event) => {
        if (!isDraggingFiles(event.dataTransfer)) return
        event.preventDefault()
        setDropping(true)
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target || !event.currentTarget.contains(event.relatedTarget as Node | null))
          setDropping(false)
      }}
      onDrop={(event) => {
        if (!isDraggingFiles(event.dataTransfer)) return
        event.preventDefault()
        setDropping(false)
        void importFiles([...(event.dataTransfer?.files ?? [])])
      }}
    >
      <div class="library__toolbar">
        <h2 class="library__title">
          Library <span class="library__count numeric">{library.length}</span>
        </h2>
        <button type="button" class="button button--tonal" disabled={importing} onClick={() => picker.current?.click()}>
          {importing ? 'Importing…' : 'Import'}
        </button>
        <button
          type="button"
          class={`button ${creating ? 'button--tonal' : 'button--soft'}`}
          aria-expanded={creating}
          onClick={() => {
            setCreating(!creating)
          }}
        >
          {creating ? 'Close' : 'Generate'}
        </button>
        <input
          ref={picker}
          type="file"
          accept=".mp3,.wav,audio/mpeg,audio/wav"
          multiple
          hidden
          onChange={(event) => {
            const files = [...(event.currentTarget.files ?? [])]
            event.currentTarget.value = ''
            void importFiles(files)
          }}
        />
      </div>
      {creating ? <CreatePanel session={session} generator={generator} /> : null}
      {library.length === 0 ? null : (
        <LibraryFilters form={filterForm} genres={genres} instruments={instrumentsIn(library)} onChange={setFilterForm} />
      )}
      <GenreSuggestions genres={[...new Set([...genres, ...knownGenres])].sort()} />
      <ul class="fragment-list">
        {shown.map((fragment) => (
          <FragmentRow
            key={fragment.id}
            fragment={fragment}
            clips={session.clips}
            preview={preview.state}
            onTogglePreview={() => {
              preview.toggle(fragment)
            }}
            looping={preview.looped.has(fragment.id)}
            onToggleLoop={() => {
              preview.toggleLoop(fragment.id)
            }}
            onCorrect={(metadata) => {
              void correctMetadata({ ports: session.ports, fragmentId: fragment.id, metadata }).then((fact) => {
                session.record([fact])
              })
            }}
            stems={stemsActionOf(fragment)}
            stemsRequest={stems.fragmentId === fragment.id ? stems.state : idleRequest}
          />
        ))}
      </ul>
      <EmptyState total={library.length} shown={shown.length} filtering={isFiltering(filterForm)} />
      <p class="legend numeric">
        <span class="legend__item">
          <span class="bpm__value--declared">90</span> declared
        </span>
        <span class="legend__item">
          <span class="bpm__value--estimated_from_duration">~90</span> estimated
        </span>
        <span class="legend__item">
          <span class="bpm__value--unknown">?</span> unknown
        </span>
      </p>
      <div class="drop-overlay" aria-hidden="true">
        Drop MP3 or WAV files
      </div>
    </section>
  )
}

type EmptyStateProps = { readonly total: number; readonly shown: number; readonly filtering: boolean }

const EmptyState = ({ total, shown, filtering }: EmptyStateProps) => {
  if (total === 0)
    return (
      <div class="empty">
        <p class="empty__title">Drop loops here</p>
        <p>
          MP3 or WAV. Tempo, bars, key, stem and genre are read from names like{' '}
          <span class="numeric">Drill 90BPM 4Bars Sub Loop Am.wav</span>. Or generate a loop or a section.
        </p>
      </div>
    )
  if (shown === 0 && filtering) return <p class="empty">No fragment matches these filters.</p>
  return null
}

const importNotice = ({ facts, skipped }: ImportOutcome): Notice => {
  const imported = `Imported ${String(facts.length)} ${facts.length === 1 ? 'file' : 'files'}.`
  if (skipped.length === 0) return { type: 'info', text: imported }
  const reasons = skipped.map(({ fileName, reason }) => `${fileName} (${explainSkip(reason)})`).join(', ')
  return { type: facts.length === 0 ? 'error' : 'info', text: `${imported} Skipped: ${reasons}.` }
}
