// The one library of fragments: files dropped or picked come in here, and so
// do generated loops, sections and stems. Search and filters narrow the list.
// Beside the grid where there is room; on a narrow screen, a sheet that waits
// at the foot of the page, its title in view, and comes up over the grid.
// A fragment goes to the grid by dragging, or by its "To grid" button; a cell
// that asked for a loop gets the one chosen here.

import { useEffect, useRef, useState } from 'preact/hooks'
import { editGrid } from '../../app/editGrid.ts'
import { separateStemsOf } from '../../app/generate.ts'
import { importAudioFiles, type ImportOutcome } from '../../app/importFiles.ts'
import { correctMetadata } from '../../app/project.ts'
import type { Fragment, FragmentId } from '../../domain/fragment.ts'
import { knownGenres } from '../../domain/genre.ts'
import { searchLibrary } from '../../domain/library.ts'
import { CreatePanel } from '../create/CreatePanel.tsx'
import { idleRequest, type RequestState } from '../create/requestState.ts'
import { needsKeyReason, type Generator } from '../generator.ts'
import { explainGridEditProblem, explainSkip } from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import { explainPlacing, placingNothing, type Placing } from '../placing.ts'
import type { Notice } from '../shell/notice.ts'
import { focusRegion, songRegionId } from '../shell/regions.ts'
import { narrowScreen, useMediaQuery } from '../shell/useMediaQuery.ts'
import { emptyFilterForm, genresIn, instrumentsIn, isFiltering, libraryFilterOf } from './filterForm.ts'
import { isDraggingFiles } from './fragmentDrag.ts'
import { FragmentRow, type StemsAction, type ToGridAction } from './FragmentRow.tsx'
import { GenreSuggestions } from './GenreControl.tsx'
import { LibraryFilters } from './LibraryFilters.tsx'
import { usePreview } from './usePreview.ts'

type LibraryPanelProps = {
  readonly session: ProjectSession
  readonly generator: Generator
  /** What is on its way to a cell, if anything. */
  readonly placing: Placing
  readonly onPlacing: (placing: Placing) => void
  readonly onNotice: (notice: Notice) => void
}

/** Where the library is: beside the grid, or a sheet at the foot of a narrow screen. */
type LibraryPlace = 'beside' | 'sheet_closed' | 'sheet_open'

/** One split at a time: the request and the fragment it is for. */
type StemsRequest = { readonly fragmentId: FragmentId | undefined; readonly state: RequestState }

export const LibraryPanel = ({ session, generator, placing, onPlacing, onNotice }: LibraryPanelProps) => {
  const { library } = session.project
  const [filterForm, setFilterForm] = useState(emptyFilterForm)
  const [creating, setCreating] = useState(false)
  const [dropping, setDropping] = useState(false)
  const [importing, setImporting] = useState(false)
  const [stems, setStems] = useState<StemsRequest>({ fragmentId: undefined, state: idleRequest })
  const picker = useRef<HTMLInputElement>(null)
  const narrow = useMediaQuery(narrowScreen)
  const [sheetUp, setSheetUp] = useState(false)
  const place: LibraryPlace = !narrow ? 'beside' : sheetUp ? 'sheet_open' : 'sheet_closed'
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
    // What came in is worth a look.
    if (outcome.facts.length > 0) setSheetUp(true)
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

  // A cell that asks for a loop brings the library up, with the focus in it; a loop picked up here needs the grid in view.
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (placing.type === 'loop_for_cell') {
      setSheetUp(true)
      // Once the sheet is up and no longer inert.
      requestAnimationFrame(() => body.current?.querySelector<HTMLElement>('.fragment__to-grid')?.focus())
    }
    if (placing.type === 'fragment') setSheetUp(false)
  }, [placing.type])

  const giveToCell = async (fragment: Fragment) => {
    if (placing.type !== 'loop_for_cell') return
    const { path, cell } = placing
    const edit = { type: 'set_cell', path, ...cell, content: { type: 'loop', fragmentId: fragment.id } } as const
    const result = await editGrid({ ports: session.ports, song: session.project.song, edits: [edit] })
    if (result.type === 'ok') session.record(result.value)
    else onNotice({ type: 'error', text: explainGridEditProblem(result.error) })
    onPlacing(placingNothing)
    setSheetUp(false)
    focusRegion(songRegionId)
  }

  const toGridActionOf = (fragment: Fragment): ToGridAction => {
    if (placing.type === 'loop_for_cell')
      return { type: 'wanted', cell: placing.label, give: () => void giveToCell(fragment) }
    if (placing.type === 'fragment' && placing.fragmentId === fragment.id)
      return {
        type: 'picked',
        putBack: () => {
          onPlacing(placingNothing)
        },
      }
    return {
      type: 'offer',
      pick: () => {
        onPlacing({ type: 'fragment', fragmentId: fragment.id, name: fragment.name })
      },
    }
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
    <>
      {place === 'sheet_open' ? (
        <div
          class="sheet-backdrop"
          onClick={() => {
            setSheetUp(false)
          }}
        />
      ) : null}
      <section
        class={`library library--${place}${dropping ? ' is-dropping' : ''}`}
        aria-label="Library"
        onKeyDown={(event) => {
          // Escape in a field with text in it empties or reverts the field: the sheet stays.
          const typing = event.target instanceof HTMLInputElement && event.target.value !== ''
          if (event.key !== 'Escape' || place !== 'sheet_open' || typing) return
          // Handled here: the same press does not also go up a level in the grid behind.
          event.preventDefault()
          if (placing.type === 'loop_for_cell') onPlacing(placingNothing)
          setSheetUp(false)
          // The focus was in what closes: it goes to the handle, not nowhere.
          event.currentTarget.querySelector<HTMLElement>('.library__handle')?.focus()
        }}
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
        <button
          type="button"
          class="skip-link"
          onClick={() => {
            focusRegion(songRegionId)
          }}
        >
          Skip to the song
        </button>
        <div class="library__toolbar">
          <LibraryTitle
            count={library.length}
            place={place}
            onToggle={() => {
              setSheetUp(!sheetUp)
            }}
          />
          <button type="button" class="button button--tonal" disabled={importing} onClick={() => picker.current?.click()}>
            {importing ? 'Importing…' : 'Import'}
          </button>
          <button
            type="button"
            class={`button ${creating ? 'button--tonal' : 'button--soft'}`}
            aria-expanded={creating}
            onClick={() => {
              setCreating(!creating)
              if (!creating) setSheetUp(true)
            }}
          >
            Generate
            <span class={`caret${creating ? ' is-open' : ''}`} aria-hidden="true" />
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
        {/* Under a closed sheet nothing can be reached: not by Tab either. */}
        <div ref={body} class="library__body" inert={place === 'sheet_closed'}>
          {placing.type === 'loop_for_cell' ? (
            <div class="placing placing--library" role="status">
              <span class="placing__text">{explainPlacing(placing)}</span>
              <button
                type="button"
                class="button button--tonal button--small"
                onClick={() => {
                  onPlacing(placingNothing)
                }}
              >
                Cancel
              </button>
            </div>
          ) : null}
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
                toGrid={toGridActionOf(fragment)}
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
        </div>
        <div class="drop-overlay" aria-hidden="true">
          Drop MP3 or WAV files
        </div>
      </section>
    </>
  )
}

type LibraryTitleProps = { readonly count: number; readonly place: LibraryPlace; readonly onToggle: () => void }

// The title of the panel; of a sheet, also the handle that brings it up and down.
const LibraryTitle = ({ count, place, onToggle }: LibraryTitleProps) => (
  <h2 class="library__title">
    {place === 'beside' ? (
      <>
        Library <span class="library__count numeric">{count}</span>
      </>
    ) : (
      <button type="button" class="library__handle" aria-expanded={place === 'sheet_open'} onClick={onToggle}>
        Library <span class="library__count numeric">{count}</span>
        <span class={`caret caret--up${place === 'sheet_open' ? ' is-open' : ''}`} aria-hidden="true" />
      </button>
    )}
  </h2>
)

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
