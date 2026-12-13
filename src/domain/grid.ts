// The song as a grid: tracks are rows, sections are columns. A cell is empty,
// holds a loop, or holds a whole nested grid that plays as one composed loop.
// Every change is a GridEdit value: the fact log records them, and the grid is
// what they add up to.

import { barsToSeconds, type Tempo } from './bars.ts'
import type { FragmentId } from './fragment.ts'
import { unknownKey, type KeyState } from './key.ts'
import { failed, ok, type Result } from './result.ts'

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

export type Cell =
  | { readonly type: 'empty' }
  | { readonly type: 'loop'; readonly fragmentId: FragmentId }
  | { readonly type: 'section'; readonly grid: Grid }

export type SectionParams = {
  readonly name: string
  readonly bars: number
  readonly tempo: Tempo
  /** Unknown: the loops play in their own key. */
  readonly key: KeyState
}

export type Section = SectionParams & {
  readonly id: SectionId
  /** By track; a track without an entry is empty in this section. */
  readonly cells: Readonly<Record<TrackId, Cell>>
}

export type Grid = { readonly tracks: readonly Track[]; readonly sections: readonly Section[] }

export const emptyGrid: Grid = { tracks: [], sections: [] }

/** No track and no section: a song not started yet. */
export const isEmptyGrid = (grid: Grid): boolean => grid.tracks.length === 0 && grid.sections.length === 0

export const emptyCell: Cell = { type: 'empty' }

export type CellAtInput = { readonly section: Section; readonly trackId: TrackId }

export const cellAt = ({ section, trackId }: CellAtInput): Cell => section.cells[trackId] ?? emptyCell

export const sectionSeconds = (section: SectionParams): number =>
  barsToSeconds({ bars: section.bars, tempo: section.tempo })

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

/** The section whose cell holds the grid at the end of the path; undefined for the song itself. */
export const enclosingSectionAt = ({ grid, path }: GridAtInput): Section | undefined => {
  const last = path.at(-1)
  const parent = last === undefined ? undefined : gridAt({ grid, path: path.slice(0, -1) })
  return parent?.sections.find(({ id }) => id === last?.sectionId)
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
      readonly params: SectionParams
    }
  | { readonly type: 'set_track_volume'; readonly path: GridPath; readonly trackId: TrackId; readonly volume: number }

export type GridEditProblem =
  | { readonly type: 'path_not_found' }
  | { readonly type: 'track_not_found'; readonly trackId: TrackId }
  | { readonly type: 'section_not_found'; readonly sectionId: SectionId }
  | { readonly type: 'duplicate_id'; readonly id: string }
  | { readonly type: 'invalid_section_params'; readonly message: string }
  | { readonly type: 'invalid_track_volume'; readonly message: string }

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
      return addSection({ grid, sectionId: edit.sectionId, params: edit.params })
    case 'remove_section':
      return removeSection({ grid, sectionId: edit.sectionId })
    case 'set_cell':
      return setCell({ grid, sectionId: edit.sectionId, trackId: edit.trackId, content: edit.content })
    case 'set_section_params':
      return setSectionParams({ grid, sectionId: edit.sectionId, params: edit.params })
    case 'set_track_volume':
      return setTrackVolume({ grid, trackId: edit.trackId, volume: edit.volume })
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
    tracks: grid.tracks.filter(({ id }) => id !== trackId),
    sections: grid.sections.map((section) => ({
      ...section,
      cells: withoutKey({ record: section.cells, key: trackId }),
    })),
  })
}

type AddSectionInput = { readonly grid: Grid; readonly sectionId: SectionId; readonly params: SectionParams }

const addSection = ({ grid, sectionId, params }: AddSectionInput): GridEditResult => {
  if (hasSection({ grid, sectionId })) return failed({ type: 'duplicate_id', id: sectionId })
  const checked = checkSectionParams(params)
  if (checked.type === 'failed') return checked
  return ok({ ...grid, sections: [...grid.sections, { ...checked.value, id: sectionId, cells: {} }] })
}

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

type SetSectionParamsInput = { readonly grid: Grid; readonly sectionId: SectionId; readonly params: SectionParams }

const setSectionParams = ({ grid, sectionId, params }: SetSectionParamsInput): GridEditResult => {
  const checked = checkSectionParams(params)
  if (checked.type === 'failed') return checked
  return changeSection({ grid, sectionId, change: (section) => ok({ ...section, ...checked.value }) })
}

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

export const sectionLimits = { bars: { min: 1, max: 256 }, bpm: { min: 20, max: 400 } } as const

const checkSectionParams = (params: SectionParams): Result<SectionParams, GridEditProblem> => {
  const { bars, bpm } = sectionLimits
  if (!Number.isInteger(params.bars) || params.bars < bars.min || params.bars > bars.max)
    return invalidParams(`Bars go from ${String(bars.min)} to ${String(bars.max)}, in whole bars.`)
  if (!(params.tempo.bpm >= bpm.min && params.tempo.bpm <= bpm.max))
    return invalidParams(`BPM go from ${String(bpm.min)} to ${String(bpm.max)}.`)
  return ok(params)
}

const invalidParams = (message: string) => failed<GridEditProblem>({ type: 'invalid_section_params', message })

// --- what new tracks and sections start as --------------------------------------------------

export const newTrackName = (grid: Grid): string => `Track ${String(grid.tracks.length + 1)}`

const firstSectionParams: Omit<SectionParams, 'name'> = { bars: 8, tempo: { bpm: 120 }, key: unknownKey }

export type NewSectionParamsInput = {
  readonly grid: Grid
  /** For a nested grid, the section it sits in. */
  readonly enclosing: SectionParams | undefined
}

/**
 * A new section continues the song: the bars, tempo and key of the last
 * section of its grid; in a nested grid still without sections, those of the
 * section it sits in, so that it plays there unchanged.
 */
export const newSectionParams = ({ grid, enclosing }: NewSectionParamsInput): SectionParams => {
  const { bars, tempo, key } = grid.sections.at(-1) ?? enclosing ?? firstSectionParams
  return { name: `Section ${String(grid.sections.length + 1)}`, bars, tempo, key }
}

/** A grid to start by hand: one track and one section, with nothing in the cell. */
export const blankGrid = ({ newId }: { readonly newId: () => string }): Grid => ({
  tracks: [{ id: newId(), name: newTrackName(emptyGrid), thread: 0 }],
  sections: [{ ...newSectionParams({ grid: emptyGrid, enclosing: undefined }), id: newId(), cells: {} }],
})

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
    change: (section) =>
      ok({ ...section, cells: { ...section.cells, [step.trackId]: { type: 'section', grid: changed.value } } }),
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
