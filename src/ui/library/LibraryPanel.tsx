// The one library of fragments: files dropped or picked come in here, and so
// do generated loops, sections and stems. Search and filters narrow the list.
// Beside the grid where there is room; on a narrow screen, a sheet that waits
// at the foot of the page, its title in view, and comes up over the grid.
// Rows can be selected, to tag several at once; a folder dropped tags its
// files with its name, as a pack.
// A fragment goes to the grid by dragging, or by its "To grid" button; a cell
// that asked for a loop gets the one chosen here. What the library lacks is a
// link away: ElevenMusic Sounds, whose loops are downloaded and dropped here.

import { useEffect, useRef, useState } from 'preact/hooks'
import { editGrid } from '../../app/editGrid.ts'
import { separateStemsOf } from '../../app/generate.ts'
import { importAudioFiles, type FileToImport, type ImportOutcome } from '../../app/importFiles.ts'
import { describeFragment, removeFragment, renameFragment, tweakClip } from '../../app/project.ts'
import { removeCollection, saveCollection } from '../../app/collections.ts'
import { changeTags, renameTag, styleTag } from '../../app/tags.ts'
import type { Collection } from '../../domain/collections.ts'
import { foldFacts } from '../../domain/facts.ts'
import { isSeparable, type Fragment, type FragmentId } from '../../domain/fragment.ts'
import type { StemVariant } from '../../domain/generation.ts'
import { knownGenres } from '../../domain/genre.ts'
import { cellsPlaying } from '../../domain/grid.ts'
import { commonInstruments, pitchOf } from '../../domain/instrument.ts'
import { valueOf } from '../../domain/known.ts'
import { searchLibrary, tagRenamedInFilter } from '../../domain/library.ts'
import { tagsInLibrary, type TagChange } from '../../domain/tags.ts'
import { CreatePanel } from '../create/CreatePanel.tsx'
import { idleRequest, type RequestState } from '../create/requestState.ts'
import { needsKeyReason, type Generator } from '../generator.ts'
import {
  explainGridEditProblem,
  explainSilentStems,
  explainSkip,
  explainStemsKept,
  stemsRequestError,
} from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import { explainPlacing, placingNothing, type Placing } from '../placing.ts'
import type { Notice } from '../shell/notice.ts'
import { focusRegion, songRegionId } from '../shell/regions.ts'
import { narrowScreen, useMediaQuery } from '../shell/useMediaQuery.ts'
import { Collections } from './Collections.tsx'
import { emptyFilterForm, filterFormOf, genresIn, instrumentsIn, isFiltering, libraryFilterOf, metersIn, type FilterForm } from './filterForm.ts'
import { entriesDropped, filesOfEntries } from './droppedFiles.ts'
import { isDraggingFiles } from './fragmentDrag.ts'
import { FragmentRow, type RowSelection, type StemsAction, type ToGridAction } from './FragmentRow.tsx'
import { SelectionBar } from './SelectionBar.tsx'
import { TagSuggestions, type TagContext } from './TagControls.tsx'
import { GenreSuggestions } from './GenreControl.tsx'
import { InstrumentSuggestions } from './MetadataFields.tsx'
import { LibraryFilters } from './LibraryFilters.tsx'
import { usePreview } from './usePreview.ts'
import { useTips } from '../tips/useTips.ts'

type LibraryPanelProps = {
  readonly session: ProjectSession
  readonly generator: Generator
  /** What is on its way to a cell, if anything. */
  readonly placing: Placing
  readonly onPlacing: (placing: Placing) => void
  readonly onNotice: (notice: Notice) => void
  /** Takes the last step back: offered after a fragment is deleted. */
  readonly onUndo: () => void
  /** The filters, shared with Compose: what the library shows is what a song is composed from. */
  readonly filterForm: FilterForm
  readonly onFilterForm: (form: FilterForm) => void
}

/** Where ElevenMusic keeps its free loops and sounds: a link only, the API does not list them. */
export const elevenMusicSoundsUrl = 'https://elevenmusic.io/sounds'

/** Where the library is: beside the grid, or a sheet at the foot of a narrow screen. */
type LibraryPlace = 'beside' | 'sheet_closed' | 'sheet_open'

/** One split at a time: the request and the fragment it is for. */
type StemsRequest = { readonly fragmentId: FragmentId | undefined; readonly state: RequestState }

export const LibraryPanel = ({
  session,
  generator,
  placing,
  onPlacing,
  onNotice,
  onUndo,
  filterForm,
  onFilterForm: setFilterForm,
}: LibraryPanelProps) => {
  const { library } = session.project
  const tips = useTips()
  const [creating, setCreating] = useState(false)
  const [dropping, setDropping] = useState(false)
  const [importing, setImporting] = useState(false)
  const [stems, setStems] = useState<StemsRequest>({ fragmentId: undefined, state: idleRequest })
  const picker = useRef<HTMLInputElement>(null)
  const narrow = useMediaQuery(narrowScreen)
  const [sheetUp, setSheetUp] = useState(false)
  const place: LibraryPlace = !narrow ? 'beside' : sheetUp ? 'sheet_open' : 'sheet_closed'
  const preview = usePreview({ clips: session.clips, library })
  const filter = libraryFilterOf(filterForm)
  const shown = searchLibrary({ fragments: library, filter })
  const genres = genresIn(library)
  // Selecting is a mode: off, the rows show no boxes. What is selected and out of sight is left alone.
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<FragmentId>>(new Set())
  const selectedShown = shown.filter(({ id }) => selected.has(id)).map(({ id }) => id)
  const tags = tagsInLibrary(library)
  const { tagColors } = session.project

  const retag = async ({ fragmentIds, change }: { readonly fragmentIds: readonly FragmentId[]; readonly change: TagChange }) => {
    if (fragmentIds.length === 0) return
    session.record([await changeTags({ ports: session.ports, fragmentIds, ...change })])
  }

  const tagContext: TagContext = {
    all: tags,
    colors: tagColors,
    uses: (tag) => library.filter((fragment) => fragment.tags.includes(tag)).length,
    style: ({ tag, color }) => {
      void styleTag({ ports: session.ports, tag, color }).then((fact) => {
        session.record([fact])
      })
    },
    rename: ({ from, to }) => {
      const { collections } = session.project
      void renameTag({ ports: session.ports, library, colors: tagColors, collections, from, to }).then(session.record)
      // The filters in use ask for the new name too: the rows they showed stay in sight.
      const { tags: renamed = filterForm.tags } = tagRenamedInFilter({ filter: { tags: filterForm.tags }, from, to })
      setFilterForm({ ...filterForm, tags: renamed })
    },
  }

  const selectionOf = (fragment: Fragment): RowSelection =>
    selecting
      ? {
          type: 'on',
          selected: selected.has(fragment.id),
          toggle: () => {
            const next = new Set(selected)
            if (!next.delete(fragment.id)) next.add(fragment.id)
            setSelected(next)
          },
        }
      : { type: 'off' }

  const importFiles = async (files: readonly FileToImport[]) => {
    if (files.length === 0) return
    setImporting(true)
    const outcome = await importAudioFiles({ ports: session.ports, library, files })
    setImporting(false)
    session.record(outcome.facts)
    onNotice(
      importNotice({
        outcome,
        hidden: hiddenByFilters({ outcome, filtering: isFiltering(filterForm), shownBy: filter }),
        clearFilters: () => {
          setFilterForm(emptyFilterForm)
        },
      }),
    )
    if (foldFacts(outcome.facts).library.some(isGuessed)) tips.offer('guess')
    // What came in is worth a look.
    if (outcome.facts.length > 0) setSheetUp(true)
  }

  const separate = async ({ fragment, variant }: { readonly fragment: Fragment; readonly variant: StemVariant }) => {
    if (generator.type !== 'ready') return
    setStems({ fragmentId: fragment.id, state: { type: 'running' } })
    const result = await separateStemsOf({ ports: session.ports, generation: generator.port, parent: fragment, variant })
    if (result.type === 'failed') {
      setStems({ fragmentId: fragment.id, state: { type: 'failed', error: stemsRequestError({ error: result.error, variant }) } })
      return
    }
    const { fact, silentStems } = result.value
    session.record([fact])
    const kept = fact.type === 'stems_separated' ? fact.stems.map(({ stemName }) => stemName) : []
    const message = explainStemsKept({ kept })
    const warning = explainSilentStems({ variant, kept, silent: silentStems })
    setStems({
      fragmentId: fragment.id,
      state: warning === undefined ? { type: 'done', message } : { type: 'done_with_warning', message, warning },
    })
    // Said in the row and in the notice: the row may be out of view by now.
    onNotice({ type: 'info', text: warning === undefined ? message : `${message} ${warning}` })
  }

  const rename = async ({ fragment, name }: { readonly fragment: Fragment; readonly name: string }) => {
    session.record([await renameFragment({ ports: session.ports, fragmentId: fragment.id, name })])
  }

  const save = async (collection: Collection) => {
    session.record([await saveCollection({ ports: session.ports, collection })])
  }

  // Removed at once, like a fragment: the way back is in the notice, and in Undo. Its fragments stay.
  const forget = async (name: string) => {
    session.record([await removeCollection({ ports: session.ports, name })])
    onNotice({ type: 'info', text: `Removed the collection “${name}”.`, action: { label: 'Undo', run: onUndo } })
  }

  // Deleted at once: the way back is in the notice, and in Undo.
  const remove = async (fragment: Fragment) => {
    const cells = cellsPlaying({ grid: session.project.song, fragmentId: fragment.id })
    session.record([await removeFragment({ ports: session.ports, fragmentId: fragment.id })])
    if (placing.type === 'fragment' && placing.fragmentId === fragment.id) onPlacing(placingNothing)
    const emptied = cells === 0 ? '' : ` ${String(cells)} ${cells === 1 ? 'cell' : 'cells'} emptied.`
    onNotice({ type: 'info', text: `Deleted “${fragment.name}”.${emptied}`, action: { label: 'Undo', run: onUndo } })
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
    if (!isSeparable(fragment)) return { type: 'hidden' }
    if (generator.type === 'needs_key') return { type: 'unavailable', reason: needsKeyReason }
    if (stems.state.type === 'running') return { type: 'unavailable', reason: 'Another split is running.' }
    return {
      type: 'available',
      spends: generator.source !== 'fake',
      run: (variant) => {
        void separate({ fragment, variant })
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
          // Read now: once the drop is handled, the browser forgets what it brought.
          const entries = entriesDropped(event.dataTransfer)
          const files = [...(event.dataTransfer?.files ?? [])]
          void (entries.length === 0 ? Promise.resolve(files) : filesOfEntries(entries)).then(importFiles)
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
          {library.length === 0 ? null : (
            <button
              type="button"
              class={`button ${selecting ? 'button--soft' : 'button--tonal'}`}
              aria-pressed={selecting}
              title="Select rows, to tag several at once"
              onClick={() => {
                setSelecting(!selecting)
                setSelected(new Set())
              }}
            >
              Select
            </button>
          )}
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
          {/* Closed, it stays mounted: a request under way goes on, and the brief and its outcome are there on reopening. */}
          <div hidden={!creating}>
            <CreatePanel session={session} generator={generator} />
          </div>
          {library.length === 0 ? null : (
            <Collections
              collections={session.project.collections}
              filter={filter}
              onOpen={(collection) => {
                setFilterForm(filterFormOf(collection.filter))
              }}
              onSave={(collection) => {
                void save(collection)
              }}
              onRemove={(name) => {
                void forget(name)
              }}
            />
          )}
          {library.length === 0 ? null : (
            <LibraryFilters
              form={filterForm}
              genres={genres}
              instruments={instrumentsIn(library)}
              meters={metersIn(library)}
              tags={tags}
              tagColors={tagColors}
              shown={shown.length}
              total={library.length}
              onChange={setFilterForm}
            />
          )}
          {selecting ? (
            <SelectionBar
              selected={selectedShown.length}
              shown={shown.length}
              onAll={() => {
                setSelected(new Set(shown.map(({ id }) => id)))
              }}
              onNone={() => {
                setSelected(new Set())
              }}
              onChange={(change) => {
                void retag({ fragmentIds: selectedShown, change })
              }}
              onDone={() => {
                setSelecting(false)
                setSelected(new Set())
              }}
            />
          ) : null}
          <GenreSuggestions genres={[...new Set([...genres, ...knownGenres])].sort()} />
          <TagSuggestions tags={tags} />
          <InstrumentSuggestions instruments={[...new Set([...instrumentsIn(library), ...commonInstruments])].sort()} />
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
                onSeekPreview={(seconds) => {
                  preview.seek(fragment, seconds)
                }}
                previewPosition={preview.positionSeconds}
                looping={preview.looped.has(fragment.id)}
                onToggleLoop={() => {
                  preview.toggleLoop(fragment.id)
                }}
                onDescribe={(patch) => {
                  void describeFragment({ ports: session.ports, fragmentId: fragment.id, patch }).then((fact) => {
                    session.record([fact])
                  })
                }}
                onRename={(name) => {
                  void rename({ fragment, name })
                }}
                onTweak={(tweak) => {
                  void tweakClip({ ports: session.ports, fragmentId: fragment.id, tweak }).then((fact) => {
                    session.record([fact])
                  })
                }}
                cellsPlaying={cellsPlaying({ grid: session.project.song, fragmentId: fragment.id })}
                onRemove={() => {
                  void remove(fragment)
                }}
                toGrid={toGridActionOf(fragment)}
                stems={stemsActionOf(fragment)}
                stemsRequest={stems.fragmentId === fragment.id ? stems.state : idleRequest}
                tagContext={tagContext}
                onChangeTags={(change) => {
                  void retag({ fragmentIds: [fragment.id], change })
                }}
                selection={selectionOf(fragment)}
              />
            ))}
          </ul>
          <EmptyState
            total={library.length}
            shown={shown.length}
            filtering={isFiltering(filterForm)}
            onClearFilters={() => {
              setFilterForm(emptyFilterForm)
            }}
          />
          {library.length === 0 ? null : (
            <p class="library__foot">
              <BpmLegend library={library} />
              <SoundsLink />
            </p>
          )}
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

type EmptyStateProps = {
  readonly total: number
  readonly shown: number
  readonly filtering: boolean
  readonly onClearFilters: () => void
}

const EmptyState = ({ total, shown, filtering, onClearFilters }: EmptyStateProps) => {
  if (total === 0)
    return (
      <div class="empty">
        <p class="empty__title">Drop loops here</p>
        <p>
          MP3 or WAV. Tempo, bars, key, stem and genre are read from names like{' '}
          <span class="numeric">Drill 90BPM 4Bars Sub Loop Am.wav</span>. Or generate a loop or a section.
        </p>
        <p>
          <SoundsLink />
        </p>
      </div>
    )
  if (shown === 0 && filtering)
    return (
      <div class="empty">
        <p>Nothing in the library matches.</p>
        <p class="empty__actions">
          <button type="button" class="button button--tonal button--small" onClick={onClearFilters}>
            Clear filters
          </button>
          <SoundsLink />
        </p>
      </div>
    )
  return null
}

/** Out to ElevenMusic Sounds, in a tab of its own: download a loop there, drop it here. */
const SoundsLink = () => (
  <a
    class="sounds-link"
    href={elevenMusicSoundsUrl}
    target="_blank"
    rel="noopener noreferrer"
    title="Free loops and sounds by ElevenLabs: download one, then drop it here"
  >
    Find more on ElevenMusic Sounds
    <span aria-hidden="true"> ↗</span>
  </a>
)

/** What the tempo figures of the rows mean: only the kinds the library shows. */
const BpmLegend = ({ library }: { readonly library: readonly Fragment[] }) => {
  const hasUnknown = library.some(({ metadata }) => metadata.bpm.type === 'unknown')
  const hasEstimated = library.some(({ metadata }) => metadata.bpm.type === 'estimated')
  return (
    <span class="legend numeric">
      <span class="legend__item">
        <span class="bpm__value--declared">90</span> BPM declared
      </span>
      {hasEstimated ? (
        <span class="legend__item">
          <span class="bpm__value--estimated">~90</span> estimated
        </span>
      ) : null}
      {hasUnknown ? (
        <span class="legend__item">
          <span class="bpm__value--unknown">?</span> unknown: set it, or a cell guesses it from the length
        </span>
      ) : null}
    </span>
  )
}

// A tempo or a key nobody declared: the grid will guess the one and leave the other alone.
const isGuessed = ({ metadata }: Fragment): boolean =>
  metadata.bpm.type !== 'declared' || (metadata.key.type !== 'declared' && pitchOf(valueOf(metadata.instrument)) === 'pitched')

type HiddenByFiltersInput = {
  readonly outcome: ImportOutcome
  readonly filtering: boolean
  readonly shownBy: ReturnType<typeof libraryFilterOf>
}

// How many of the files just imported the filters keep out of sight.
const hiddenByFilters = ({ outcome, filtering, shownBy }: HiddenByFiltersInput): number => {
  if (!filtering) return 0
  const { library } = foldFacts(outcome.facts)
  return library.length - searchLibrary({ fragments: library, filter: shownBy }).length
}

type ImportNoticeInput = { readonly outcome: ImportOutcome; readonly hidden: number; readonly clearFilters: () => void }

const importNotice = ({ outcome: { facts, skipped }, hidden, clearFilters }: ImportNoticeInput): Notice => {
  const imported = `Imported ${String(facts.length)} ${facts.length === 1 ? 'file' : 'files'}.`
  const hiddenText = hidden === 0 ? '' : ` ${String(hidden)} hidden by the filters.`
  const action = hidden === 0 ? undefined : { label: 'Clear filters', run: clearFilters }
  if (skipped.length === 0) return { type: 'info', text: `${imported}${hiddenText}`, action }
  const reasons = skipped.map(({ fileName, reason }) => `${fileName} (${explainSkip(reason)})`).join(', ')
  return facts.length === 0
    ? { type: 'error', text: `${imported} Skipped: ${reasons}.` }
    : { type: 'info', text: `${imported}${hiddenText} Skipped: ${reasons}.`, action }
}
