// Dragging what a cell holds to another cell of the grid in view: the drop
// reads where it came from under this type. Dragged with Alt held; moved, or copied with Ctrl as well.

import type { GridStep } from '../../domain/grid.ts'

export const cellDragType = 'application/x-stemloom-cell'

export type StartCellDragInput = { readonly data: DataTransfer; readonly from: GridStep }

export const startCellDrag = ({ data, from }: StartCellDragInput): void => {
  data.setData(cellDragType, JSON.stringify([from.sectionId, from.trackId]))
  data.effectAllowed = 'copyMove'
}

/** The cell being dragged; undefined for anything else. */
export const draggedCell = (data: DataTransfer): GridStep | undefined => {
  const text = data.getData(cellDragType)
  if (text === '') return undefined
  const [sectionId, trackId]: readonly unknown[] = JSON.parse(text) as readonly unknown[]
  return typeof sectionId === 'string' && typeof trackId === 'string' ? { sectionId, trackId } : undefined
}

/** While something is dragged over, its data cannot be read: only its types. */
export const isDraggingCell = (data: DataTransfer | null): boolean => data?.types.includes(cellDragType) ?? false
