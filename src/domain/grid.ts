// The song as a grid: tracks are rows, sections are columns. A cell is empty,
// holds a loop, or holds a whole nested grid that plays as one composed loop.
// Tempo and key go down the song: a section plays in the song's unless it has
// its own, a nested grid in the section that holds it unless it has its own,
// and so on down. Every change is a GridEdit value: the fact log records them,
// and the grid is what they add up to.

import { barsToSeconds, type Tempo } from './bars.ts'
import { bpmLimits } from './bpm.ts'
import type { FragmentId } from './fragment.ts'
import { unknownKey, type KeyState } from './key.ts'
import { failed, ok, type Result } from './result.ts'
import { checkLoopTweak, isNoLoopTweak, noLoopTweak, type LoopTweak } from './tweak.ts'

export type TrackId = string
export type SectionId = string

export type Track = {
  readonly id: TrackId
  readonly name: string
  /**
   * Which colour of the palette the track wears, as a whole number from 0: it
   * is given once, when the track is made, and stays with it wherever the track
   * ends up in the grid. Tracks made before threads were kept have none.
   */
  readonly thread?: number | undefined
  /** How loud the track plays, in decibels from full level (0) down; none is full level. */
  readonly volume?: number | undefined
}

/**
 * A cell that plays something can play it its own way: its tweak. None is the
 * loop as its section fits it; cells made before tweaks have none.
 */
export type Cell =
  | { readonly type: 'empty' }
  | { readonly type: 'loop'; readonly fragmentId: FragmentId; readonly tweak?: LoopTweak }
  | { readonly type: 'section'; readonly grid: Grid; readonly tweak?: LoopTweak }

/** A value set here, or the one of what it sits in, whatever that becomes. */
export type Inherited<T> = { readonly type: 'inherited' } | { readonly type: 'own'; readonly value: T }

export const inherited: { readonly type: 'inherited' } = { type: 'inherited' }

export const own = <T>(value: T): Inherited<T> => ({ type: 'own', value })

/** What the loops are fitted to. A key unknown: they play in their own. */
export type TempoAndKey = { readonly tempo: Tempo; readonly key: KeyState }

/**
 * The tempo and key of a grid or of a section, each its own or inherited: a
 * section inherits its grid's, a nested grid the section that holds it. An own
 * one holds, whatever happens above: a section in D stays in D when the song
 * moves to E.
 */
export type GridParams = { readonly tempo: Inherited<Tempo>; readonly key: Inherited<KeyState> }

/** Everything inherited: a new nested grid, which plays in the section that holds it. */
export const inheritedParams: GridParams = { tempo: inherited, key: inherited }

export type SectionParams = GridParams & {
  readonly name: string
  readonly bars: number
}

export type Section = SectionParams & {
  readonly id: SectionId
  /**
   * How many times in a row the section plays: it stays one section to edit,
   * and every pass changes with it. None is once.
   */
  readonly repeat?: number | undefined
  /** By track; a track without an entry is empty in this section. */
  readonly cells: Readonly<Record<TrackId, Cell>>
}

export type Grid = {
  readonly tracks: readonly Track[]
  readonly sections: readonly Section[]
  /** The song's are its own; a nested grid's follow the section that holds it until set. */
  readonly params: GridParams
}

/**
 * No track, no section, nothing set: a nested grid as it is made, and a song
 * before it is started.
 */
export const emptyGrid: Grid = { tracks: [], sections: [], params: inheritedParams }

/** No track and no section: a song not started yet. */
export const isEmptyGrid = (grid: Grid): boolean => grid.tracks.length === 0 && grid.sections.length === 0

export const emptyCell: Cell = { type: 'empty' }

export type CellAtInput = { readonly section: Pick<Section, 'cells'>; readonly trackId: TrackId }

export const cellAt = ({ section, trackId }: CellAtInput): Cell => section.cells[trackId] ?? emptyCell

/** One pass of the section, however many times it repeats. */
export const sectionSeconds = ({ bars, tempo }: { readonly bars: number; readonly tempo: Tempo }): number =>
  barsToSeconds({ bars, tempo })

/** The repeat of a section that has none. */
export const playedOnce = 1

export const repeatOf = (section: Pick<Section, 'repeat'>): number => section.repeat ?? playedOnce

// --- the tempo and key things play in -------------------------------------------------------------

/**
 * What a song plays in where it sets nothing: 120 BPM, no key. Every song
 * started sets its own; one begun before songs had them takes those of its
 * first section (see `addSection`).
 */
export const songSurroundings: TempoAndKey = { tempo: { bpm: 120 }, key: unknownKey }

export type TempoAndKeyInput = {
  readonly params: GridParams
  /** What it sits in, as that plays. */
  readonly within: TempoAndKey
}

/** Its own tempo and key where it has them, else those of what it sits in. */
export const tempoAndKeyOf = ({ params, within }: TempoAndKeyInput): TempoAndKey => ({
  tempo: params.tempo.type === 'own' ? params.tempo.value : within.tempo,
  key: params.key.type === 'own' ? params.key.value : within.key,
})

/** A section with the tempo and key it plays in, its own or inherited. */
export type PlayedSection = Omit<Section, 'tempo' | 'key'> & TempoAndKey

export type GridWithinInput = {
  readonly grid: Grid
  /** What the grid sits in: none for the song itself. */
  readonly within?: TempoAndKey | undefined
}

/** The tempo and key the grid plays in: its own, or those of what it sits in. */
export const gridTempoAndKeyOf = ({ grid, within = songSurroundings }: GridWithinInput): TempoAndKey =>
  tempoAndKeyOf({ params: grid.params, within })

/** Its sections, each with the tempo and key it plays in. */
export const playedSectionsOf = ({ grid, within }: GridWithinInput): readonly PlayedSection[] => {
  const ofGrid = gridTempoAndKeyOf({ grid, within })
  return grid.sections.map((section) => ({ ...section, ...tempoAndKeyOf({ params: section, within: ofGrid }) }))
}

/**
 * What the grid at the end of the path sits in: the song's surroundings for
 * the song, the section that holds it, as that plays, for a nested grid.
 */
export const surroundingsAt = ({ grid, path }: GridAtInput): TempoAndKey => {
  const enclosing = enclosingSectionAt({ grid, path })
  return enclosing === undefined ? songSurroundings : { tempo: enclosing.tempo, key: enclosing.key }
}

// --- the fragments a grid plays --------------------------------------------------------------

export type FragmentInGridInput = { readonly grid: Grid; readonly fragmentId: FragmentId }

/** How many cells play the fragment, in the grid and the grids nested in it. */
export const cellsPlaying = ({ grid, fragmentId }: FragmentInGridInput): number =>
  grid.sections
    .flatMap((section) => Object.values(section.cells))
    .reduce((count, cell) => count + cellsOfCellPlaying({ cell, fragmentId }), 0)

/** The grid with every cell that plays the fragment emptied, at every level. */
export const withoutFragment = ({ grid, fragmentId }: FragmentInGridInput): Grid =>
  cellsPlaying({ grid, fragmentId }) === 0
    ? grid
    : {
        ...grid,
        sections: grid.sections.map((section) => ({
          ...section,
          cells: Object.fromEntries(
            Object.entries(section.cells).flatMap(([trackId, cell]) => {
              const kept = cellWithout({ cell, fragmentId })
              return kept.type === 'empty' ? [] : [[trackId, kept]]
            }),
          ),
        })),
      }

type CellFragmentInput = { readonly cell: Cell; readonly fragmentId: FragmentId }

const cellsOfCellPlaying = ({ cell, fragmentId }: CellFragmentInput): number => {
  switch (cell.type) {
    case 'empty':
      return 0
    case 'loop':
      return cell.fragmentId === fragmentId ? 1 : 0
    case 'section':
      return cellsPlaying({ grid: cell.grid, fragmentId })
  }
}

const cellWithout = ({ cell, fragmentId }: CellFragmentInput): Cell => {
  switch (cell.type) {
    case 'empty':
      return cell
    case 'loop':
      return cell.fragmentId === fragmentId ? emptyCell : cell
    case 'section':
      return { ...cell, grid: withoutFragment({ grid: cell.grid, fragmentId }) }
  }
}

// --- navigation ---------------------------------------------------------------------------

/** One step into a nested grid: the cell that holds it. */
export type GridStep = { readonly sectionId: SectionId; readonly trackId: TrackId }

/** From the song down to a nested grid; empty for the song itself. */
export type GridPath = readonly GridStep[]

export type GridAtInput = { readonly grid: Grid; readonly path: GridPath }

/** The grid at the end of the path; undefined if the path leads nowhere. */
export const gridAt = ({ grid, path }: GridAtInput): Grid | undefined => {
  const [step, ...rest] = path
  if (step === undefined) return grid
  const nested = nestedGridAt({ grid, step })
  return nested === undefined ? undefined : gridAt({ grid: nested, path: rest })
}

export type Breadcrumb = { readonly label: string; readonly path: GridPath }

/** One crumb per level, from the song down to the end of the path; stops where the path breaks. */
export const breadcrumbsOf = ({ grid, path }: GridAtInput): readonly Breadcrumb[] => [
  { label: 'Song', path: [] },
  ...crumbsBelow({ grid, path, walked: [] }),
]

type CrumbsBelowInput = GridAtInput & { readonly walked: GridPath }

const crumbsBelow = ({ grid, path, walked }: CrumbsBelowInput): readonly Breadcrumb[] => {
  const [step, ...rest] = path
  const nested = step === undefined ? undefined : nestedGridAt({ grid, step })
  if (step === undefined || nested === undefined) return []
  const here = [...walked, step]
  return [{ label: crumbLabel({ grid, step }), path: here }, ...crumbsBelow({ grid: nested, path: rest, walked: here })]
}

type StepInput = { readonly grid: Grid; readonly step: GridStep }

/**
 * The section whose cell holds the grid at the end of the path, with the
 * tempo and key it plays in; undefined for the song itself, or where the path
 * breaks.
 */
export const enclosingSectionAt = ({ grid, path }: GridAtInput): PlayedSection | undefined =>
  enclosingBelow({ grid, path, within: songSurroundings })

type EnclosingBelowInput = GridAtInput & { readonly within: TempoAndKey }

const enclosingBelow = ({ grid, path, within }: EnclosingBelowInput): PlayedSection | undefined => {
  const [step, ...rest] = path
  const section = playedSectionsOf({ grid, within }).find(({ id }) => id === step?.sectionId)
  const nested = step === undefined ? undefined : nestedGridAt({ grid, step })
  if (section === undefined || nested === undefined) return undefined
  return rest.length === 0 ? section : enclosingBelow({ grid: nested, path: rest, within: section })
}

const nestedGridAt = ({ grid, step }: StepInput): Grid | undefined => {
  const section = grid.sections.find(({ id }) => id === step.sectionId)
  const cell = section === undefined ? emptyCell : cellAt({ section, trackId: step.trackId })
  return cell.type === 'section' ? cell.grid : undefined
}

const crumbLabel = ({ grid, step }: StepInput): string => {
  const section = grid.sections.find(({ id }) => id === step.sectionId)
  const track = grid.tracks.find(({ id }) => id === step.trackId)
  return `${section?.name ?? '?'} / ${track?.name ?? '?'}`
}

// --- edits ---------------------------------------------------------------------------------

/** What a cell is set to. A new nested section starts as an empty grid. */
export type CellContent =
  | { readonly type: 'empty' }
  | { readonly type: 'loop'; readonly fragmentId: FragmentId }
  | { readonly type: 'section' }

/** Every edit applies to the grid at its path: the song, or a nested grid. */
export type GridEdit =
  | { readonly type: 'add_track'; readonly path: GridPath; readonly track: Track }
  | { readonly type: 'rename_track'; readonly path: GridPath; readonly trackId: TrackId; readonly name: string }
  | { readonly type: 'remove_track'; readonly path: GridPath; readonly trackId: TrackId }
  | {
      readonly type: 'add_section'
      readonly path: GridPath
      readonly sectionId: SectionId
      readonly params: SectionParams
    }
  | { readonly type: 'remove_section'; readonly path: GridPath; readonly sectionId: SectionId }
  | {
      readonly type: 'set_cell'
      readonly path: GridPath
      readonly sectionId: SectionId
      readonly trackId: TrackId
      readonly content: CellContent
    }
  | {
      readonly type: 'set_section_params'
      readonly path: GridPath
      readonly sectionId: SectionId
      /**
       * Only what changes: two edits made in quick succession (bars, then
       * tempo) each keep the other's change, whatever the screen showed.
       */
      readonly params: Partial<SectionParams>
    }
  /**
   * How the cell plays what it holds: only what changes, so that two changes
   * in quick succession each keep the other's. The cell keeps what it holds;
   * a tweak back to no change at all leaves it with none.
   */
  | {
      readonly type: 'set_cell_tweak'
      readonly path: GridPath
      readonly sectionId: SectionId
      readonly trackId: TrackId
      readonly tweak: Partial<LoopTweak>
    }
  /**
   * The tempo and key of the grid at the path, what its sections follow: only
   * what changes. Inherited, a nested grid follows the section that holds it again.
   */
  | { readonly type: 'set_grid_params'; readonly path: GridPath; readonly params: Partial<GridParams> }
  | { readonly type: 'set_track_volume'; readonly path: GridPath; readonly trackId: TrackId; readonly volume: number }
  | { readonly type: 'set_section_repeat'; readonly path: GridPath; readonly sectionId: SectionId; readonly repeat: number }
  /** A copy of its own right after the section: same cells, nested grids included, under a new id and name. */
  | {
      readonly type: 'duplicate_section'
      readonly path: GridPath
      readonly sectionId: SectionId
      readonly copyId: SectionId
      readonly name: string
    }
  /** The section takes the place at `index`, counted from 0; the others close up around it. */
  | { readonly type: 'move_section'; readonly path: GridPath; readonly sectionId: SectionId; readonly index: number }
  /** What a cell holds goes to another cell of the same grid, in place of what was there; the first is left empty. */
  | { readonly type: 'move_cell'; readonly path: GridPath; readonly from: GridStep; readonly to: GridStep }
  /** The same, and the first cell keeps it: two cells that change apart from then on. */
  | { readonly type: 'copy_cell'; readonly path: GridPath; readonly from: GridStep; readonly to: GridStep }

export type GridEditProblem =
  | { readonly type: 'path_not_found' }
  | { readonly type: 'track_not_found'; readonly trackId: TrackId }
  | { readonly type: 'section_not_found'; readonly sectionId: SectionId }
  | { readonly type: 'duplicate_id'; readonly id: string }
  | { readonly type: 'invalid_section_params'; readonly message: string }
  | { readonly type: 'invalid_track_volume'; readonly message: string }
  | { readonly type: 'invalid_section_repeat'; readonly message: string }
  | { readonly type: 'invalid_section_index'; readonly message: string }
  /** An empty cell plays nothing to tweak. */
  | { readonly type: 'cell_empty' }
  | { readonly type: 'invalid_tweak'; readonly message: string }

export type GridEditResult = Result<Grid, GridEditProblem>

export type ApplyGridEditInput = { readonly grid: Grid; readonly edit: GridEdit }

export const applyGridEdit = ({ grid, edit }: ApplyGridEditInput): GridEditResult =>
  changeGridAt({ grid, path: edit.path, change: (target) => editOf({ grid: target, edit }) })

const editOf = ({ grid, edit }: ApplyGridEditInput): GridEditResult => {
  switch (edit.type) {
    case 'add_track':
      return addTrack({ grid, track: edit.track })
    case 'rename_track':
      return renameTrack({ grid, trackId: edit.trackId, name: edit.name })
    case 'remove_track':
      return removeTrack({ grid, trackId: edit.trackId })
    case 'add_section':
      return addSection({ grid, sectionId: edit.sectionId, params: edit.params, isSong: edit.path.length === 0 })
    case 'remove_section':
      return removeSection({ grid, sectionId: edit.sectionId })
    case 'set_cell':
      return setCell({ grid, sectionId: edit.sectionId, trackId: edit.trackId, content: edit.content })
    case 'set_section_params':
      return setSectionParams({ grid, sectionId: edit.sectionId, params: edit.params })
    case 'set_cell_tweak':
      return setCellTweak({ grid, sectionId: edit.sectionId, trackId: edit.trackId, tweak: edit.tweak })
    case 'set_grid_params':
      return setGridParams({ grid, params: edit.params })
    case 'set_track_volume':
      return setTrackVolume({ grid, trackId: edit.trackId, volume: edit.volume })
    case 'set_section_repeat':
      return setSectionRepeat({ grid, sectionId: edit.sectionId, repeat: edit.repeat })
    case 'duplicate_section':
      return duplicateSection({ grid, sectionId: edit.sectionId, copyId: edit.copyId, name: edit.name })
    case 'move_section':
      return moveSection({ grid, sectionId: edit.sectionId, index: edit.index })
    case 'move_cell':
      return placeCell({ grid, from: edit.from, to: edit.to, left: emptyCell })
    case 'copy_cell':
      return placeCell({ grid, from: edit.from, to: edit.to, left: undefined })
  }
}

// --- the edits, one level down ----------------------------------------------------------------

const addTrack = ({ grid, track }: { readonly grid: Grid; readonly track: Track }): GridEditResult => {
  if (hasTrack({ grid, trackId: track.id })) return failed({ type: 'duplicate_id', id: track.id })
  const checked = checkVolume(track.volume ?? fullVolume)
  return checked.type === 'failed' ? checked : ok({ ...grid, tracks: [...grid.tracks, track] })
}

type RenameTrackInput = { readonly grid: Grid; readonly trackId: TrackId; readonly name: string }

const renameTrack = ({ grid, trackId, name }: RenameTrackInput): GridEditResult =>
  hasTrack({ grid, trackId })
    ? ok({ ...grid, tracks: grid.tracks.map((track) => (track.id === trackId ? { ...track, name } : track)) })
    : failed({ type: 'track_not_found', trackId })

type SetTrackVolumeInput = { readonly grid: Grid; readonly trackId: TrackId; readonly volume: number }

const setTrackVolume = ({ grid, trackId, volume }: SetTrackVolumeInput): GridEditResult => {
  if (!hasTrack({ grid, trackId })) return failed({ type: 'track_not_found', trackId })
  const checked = checkVolume(volume)
  if (checked.type === 'failed') return checked
  return ok({ ...grid, tracks: grid.tracks.map((track) => (track.id === trackId ? { ...track, volume } : track)) })
}

const removeTrack = ({ grid, trackId }: { readonly grid: Grid; readonly trackId: TrackId }): GridEditResult => {
  if (!hasTrack({ grid, trackId })) return failed({ type: 'track_not_found', trackId })
  return ok({
    ...grid,
    tracks: grid.tracks.filter(({ id }) => id !== trackId),
    sections: grid.sections.map((section) => ({
      ...section,
      cells: withoutKey({ record: section.cells, key: trackId }),
    })),
  })
}

type AddSectionInput = {
  readonly grid: Grid
  readonly sectionId: SectionId
  readonly params: SectionParams
  /** Whether the grid is the song. */
  readonly isSong: boolean
}

const addSection = ({ grid, sectionId, params, isSong }: AddSectionInput): GridEditResult => {
  if (hasSection({ grid, sectionId })) return failed({ type: 'duplicate_id', id: sectionId })
  const checked = checkSectionParams(params)
  if (checked.type === 'failed') return checked
  return ok({
    ...grid,
    params: isSong ? songParamsAfter({ song: grid.params, section: params }) : grid.params,
    sections: [...grid.sections, { ...checked.value, id: sectionId, cells: {} }],
  })
}

type SongParamsAfterInput = { readonly song: GridParams; readonly section: GridParams }

/**
 * A song without a tempo or a key of its own, one begun before songs had
 * them, takes those of the first section that brings its own: that is what its
 * sections played in, and what a section added later goes on in. Its sections
 * keep their own: nothing that played changes.
 */
const songParamsAfter = ({ song, section }: SongParamsAfterInput): GridParams => ({
  tempo: song.tempo.type === 'own' ? song.tempo : section.tempo,
  key: song.key.type === 'own' ? song.key : section.key,
})

const removeSection = ({ grid, sectionId }: { readonly grid: Grid; readonly sectionId: SectionId }): GridEditResult =>
  hasSection({ grid, sectionId })
    ? ok({ ...grid, sections: grid.sections.filter(({ id }) => id !== sectionId) })
    : failed({ type: 'section_not_found', sectionId })

type SetCellInput = {
  readonly grid: Grid
  readonly sectionId: SectionId
  readonly trackId: TrackId
  readonly content: CellContent
}

const setCell = ({ grid, sectionId, trackId, content }: SetCellInput): GridEditResult => {
  if (!hasTrack({ grid, trackId })) return failed({ type: 'track_not_found', trackId })
  return changeSection({
    grid,
    sectionId,
    change: (section) => ok({ ...section, cells: { ...section.cells, [trackId]: cellOf(content) } }),
  })
}

type SetCellTweakInput = {
  readonly grid: Grid
  readonly sectionId: SectionId
  readonly trackId: TrackId
  readonly tweak: Partial<LoopTweak>
}

const setCellTweak = ({ grid, sectionId, trackId, tweak }: SetCellTweakInput): GridEditResult => {
  if (!hasTrack({ grid, trackId })) return failed({ type: 'track_not_found', trackId })
  return changeSection({
    grid,
    sectionId,
    change: (section) => {
      const cell = cellAt({ section, trackId })
      if (cell.type === 'empty') return failed({ type: 'cell_empty' })
      const checked = checkLoopTweak({ ...(cell.tweak ?? noLoopTweak), ...tweak })
      if (checked.type === 'failed') return checked
      return ok({ ...section, cells: { ...section.cells, [trackId]: tweakedCell({ cell, tweak: checked.value }) } })
    },
  })
}

type TweakedCellInput = { readonly cell: Exclude<Cell, { readonly type: 'empty' }>; readonly tweak: LoopTweak }

// No tweak at all is no tweak: the cell is as one never tweaked, field and all.
const tweakedCell = ({ cell, tweak }: TweakedCellInput): Cell => {
  const untweaked: Cell = cell.type === 'loop' ? { type: 'loop', fragmentId: cell.fragmentId } : { type: 'section', grid: cell.grid }
  return isNoLoopTweak(tweak) ? untweaked : { ...untweaked, tweak }
}

type SetSectionParamsInput = { readonly grid: Grid; readonly sectionId: SectionId; readonly params: Partial<SectionParams> }

const setSectionParams = ({ grid, sectionId, params }: SetSectionParamsInput): GridEditResult =>
  changeSection({
    grid,
    sectionId,
    change: (section) => {
      const checked = checkSectionParams({ ...section, ...params })
      return checked.type === 'failed' ? checked : ok({ ...section, ...params })
    },
  })

type SetGridParamsInput = { readonly grid: Grid; readonly params: Partial<GridParams> }

const setGridParams = ({ grid, params }: SetGridParamsInput): GridEditResult => {
  const checked = checkTempo({ ...grid.params, ...params }.tempo)
  return checked.type === 'failed' ? checked : ok({ ...grid, params: { ...grid.params, ...params } })
}

type SetSectionRepeatInput = { readonly grid: Grid; readonly sectionId: SectionId; readonly repeat: number }

const setSectionRepeat = ({ grid, sectionId, repeat }: SetSectionRepeatInput): GridEditResult => {
  const { min, max } = repeatLimits
  if (!Number.isInteger(repeat) || repeat < min || repeat > max)
    return failed({
      type: 'invalid_section_repeat',
      message: `A section plays from ${String(min)} to ${String(max)} times, in whole times.`,
    })
  return changeSection({ grid, sectionId, change: (section) => ok({ ...section, repeat }) })
}

type DuplicateSectionInput = {
  readonly grid: Grid
  readonly sectionId: SectionId
  readonly copyId: SectionId
  readonly name: string
}

// The cells are values, never changed in place: the copy can share them and still change apart.
const duplicateSection = ({ grid, sectionId, copyId, name }: DuplicateSectionInput): GridEditResult => {
  if (hasSection({ grid, sectionId: copyId })) return failed({ type: 'duplicate_id', id: copyId })
  const index = grid.sections.findIndex(({ id }) => id === sectionId)
  const section = grid.sections[index]
  if (section === undefined) return failed({ type: 'section_not_found', sectionId })
  return ok({ ...grid, sections: grid.sections.toSpliced(index + 1, 0, { ...section, id: copyId, name }) })
}

type MoveSectionInput = { readonly grid: Grid; readonly sectionId: SectionId; readonly index: number }

const moveSection = ({ grid, sectionId, index }: MoveSectionInput): GridEditResult => {
  const from = grid.sections.findIndex(({ id }) => id === sectionId)
  const section = grid.sections[from]
  if (section === undefined) return failed({ type: 'section_not_found', sectionId })
  if (!Number.isInteger(index) || index < 0 || index >= grid.sections.length)
    return failed({
      type: 'invalid_section_index',
      message: `A section goes from the first place to the last, ${String(grid.sections.length)}.`,
    })
  return ok({ ...grid, sections: grid.sections.toSpliced(from, 1).toSpliced(index, 0, section) })
}

type PlaceCellInput = {
  readonly grid: Grid
  readonly from: GridStep
  readonly to: GridStep
  /** What the first cell is left with; undefined leaves it as it is. */
  readonly left: Cell | undefined
}

// Onto itself, a cell stays as it is.
const placeCell = ({ grid, from, to, left }: PlaceCellInput): GridEditResult => {
  const missing = [from, to].find(({ trackId }) => !hasTrack({ grid, trackId }))
  if (missing !== undefined) return failed({ type: 'track_not_found', trackId: missing.trackId })
  const source = grid.sections.find(({ id }) => id === from.sectionId)
  if (source === undefined) return failed({ type: 'section_not_found', sectionId: from.sectionId })
  if (from.sectionId === to.sectionId && from.trackId === to.trackId) return ok(grid)
  const cell = cellAt({ section: source, trackId: from.trackId })
  const emptied = left === undefined ? ok(grid) : putCell({ grid, at: from, cell: left })
  return emptied.type === 'failed' ? emptied : putCell({ grid: emptied.value, at: to, cell })
}

type PutCellInput = { readonly grid: Grid; readonly at: GridStep; readonly cell: Cell }

const putCell = ({ grid, at, cell }: PutCellInput): GridEditResult =>
  changeSection({
    grid,
    sectionId: at.sectionId,
    change: (section) => ok({ ...section, cells: { ...section.cells, [at.trackId]: cell } }),
  })

const cellOf = (content: CellContent): Cell =>
  content.type === 'section' ? { type: 'section', grid: emptyGrid } : content

/** In decibels: full level at most, so that the master's headroom holds; muting is the way to silence. */
export const volumeLimits = { min: -36, max: 0 } as const

/** The volume of a track that has none. */
export const fullVolume = 0

const checkVolume = (volume: number): Result<number, GridEditProblem> => {
  const { min, max } = volumeLimits
  return volume >= min && volume <= max
    ? ok(volume)
    : failed({ type: 'invalid_track_volume', message: `Volume goes from ${String(min)} to ${String(max)} dB.` })
}

export const repeatLimits = { min: 1, max: 16 } as const

export const sectionLimits = { bars: { min: 1, max: 256 }, bpm: bpmLimits } as const

const checkSectionParams = (params: SectionParams): Result<SectionParams, GridEditProblem> => {
  const { bars } = sectionLimits
  if (!Number.isInteger(params.bars) || params.bars < bars.min || params.bars > bars.max)
    return invalidParams(`Bars go from ${String(bars.min)} to ${String(bars.max)}, in whole bars.`)
  const checked = checkTempo(params.tempo)
  return checked.type === 'failed' ? checked : ok(params)
}

// An inherited tempo was checked where it is set.
const checkTempo = (tempo: Inherited<Tempo>): Result<Inherited<Tempo>, GridEditProblem> => {
  const { bpm } = sectionLimits
  if (tempo.type === 'own' && !(tempo.value.bpm >= bpm.min && tempo.value.bpm <= bpm.max))
    return invalidParams(`BPM go from ${String(bpm.min)} to ${String(bpm.max)}.`)
  return ok(tempo)
}

const invalidParams = (message: string) => failed<GridEditProblem>({ type: 'invalid_section_params', message })

// --- what new tracks and sections start as --------------------------------------------------

export const newTrackName = (grid: Grid): string => `Track ${String(grid.tracks.length + 1)}`

const firstSectionBars = 8

export type NewSectionParamsInput = {
  readonly grid: Grid
  /** For a nested grid, the section it sits in. */
  readonly enclosing: Pick<SectionParams, 'bars'> | undefined
}

/**
 * A new section continues the song: the bars of the last section of its grid;
 * in a nested grid still without sections, those of the section it sits in,
 * so that it plays there unchanged. Its tempo and key are its grid's, and
 * follow them.
 */
export const newSectionParams = ({ grid, enclosing }: NewSectionParamsInput): SectionParams => ({
  name: `Section ${String(grid.sections.length + 1)}`,
  bars: grid.sections.at(-1)?.bars ?? enclosing?.bars ?? firstSectionBars,
  ...inheritedParams,
})

/** "Verse copy", then "Verse copy 2": a name no other section of the grid has. */
export const copyNameOf = ({ grid, name }: { readonly grid: Grid; readonly name: string }): string => {
  const taken = new Set(grid.sections.map((section) => section.name))
  const first = `${name} copy`
  const candidates = [first, ...Array.from({ length: grid.sections.length }, (_, index) => `${first} ${String(index + 2)}`)]
  return candidates.find((candidate) => !taken.has(candidate)) ?? first
}

/** A grid to start by hand: one track and one section, with nothing in the cell, at 120 BPM and no key. */
export const blankGrid = ({ newId }: { readonly newId: () => string }): Grid => ({
  tracks: [{ id: newId(), name: newTrackName(emptyGrid), thread: 0 }],
  sections: [{ ...newSectionParams({ grid: emptyGrid, enclosing: undefined }), id: newId(), cells: {} }],
  params: songParamsOf(songSurroundings),
})

/** A song's tempo and key, its own. */
export const songParamsOf = ({ tempo, key }: TempoAndKey): GridParams => ({ tempo: own(tempo), key: own(key) })

// --- walking the grid ----------------------------------------------------------------------

type ChangeGridAtInput = {
  readonly grid: Grid
  readonly path: GridPath
  readonly change: (grid: Grid) => GridEditResult
}

// Changes the grid at the end of the path and rebuilds the cells above it.
const changeGridAt = ({ grid, path, change }: ChangeGridAtInput): GridEditResult => {
  const [step, ...rest] = path
  if (step === undefined) return change(grid)
  const nested = nestedGridAt({ grid, step })
  if (nested === undefined) return failed({ type: 'path_not_found' })
  const changed = changeGridAt({ grid: nested, path: rest, change })
  if (changed.type === 'failed') return changed
  return changeSection({
    grid,
    sectionId: step.sectionId,
    // The cell keeps how it plays its grid.
    change: (section) => {
      const cell = cellAt({ section, trackId: step.trackId })
      const tweak = cell.type === 'section' ? cell.tweak : undefined
      const nestedCell: Cell = tweak === undefined ? { type: 'section', grid: changed.value } : { type: 'section', grid: changed.value, tweak }
      return ok({ ...section, cells: { ...section.cells, [step.trackId]: nestedCell } })
    },
  })
}

type ChangeSectionInput = {
  readonly grid: Grid
  readonly sectionId: SectionId
  readonly change: (section: Section) => Result<Section, GridEditProblem>
}

const changeSection = ({ grid, sectionId, change }: ChangeSectionInput): GridEditResult => {
  const section = grid.sections.find(({ id }) => id === sectionId)
  if (section === undefined) return failed({ type: 'section_not_found', sectionId })
  const changed = change(section)
  if (changed.type === 'failed') return changed
  return ok({ ...grid, sections: grid.sections.map((each) => (each.id === sectionId ? changed.value : each)) })
}

const hasTrack = ({ grid, trackId }: { readonly grid: Grid; readonly trackId: TrackId }): boolean =>
  grid.tracks.some(({ id }) => id === trackId)

const hasSection = ({ grid, sectionId }: { readonly grid: Grid; readonly sectionId: SectionId }): boolean =>
  grid.sections.some(({ id }) => id === sectionId)

type WithoutKeyInput<T> = { readonly record: Readonly<Record<string, T>>; readonly key: string }

const withoutKey = <T>({ record, key }: WithoutKeyInput<T>): Readonly<Record<string, T>> =>
  Object.fromEntries(Object.entries(record).filter(([each]) => each !== key))
