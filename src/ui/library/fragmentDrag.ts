// Dragging a fragment out of the library: a grid cell reads its id from the
// drag data under this type.

import type { Fragment, FragmentId } from '../../domain/fragment.ts'

export const fragmentDragType = 'application/x-stemloom-fragment'

export type StartFragmentDragInput = { readonly data: DataTransfer; readonly fragment: Fragment }

export const startFragmentDrag = ({ data, fragment }: StartFragmentDragInput): void => {
  data.setData(fragmentDragType, fragment.id)
  data.setData('text/plain', fragment.name)
  data.effectAllowed = 'copy'
}

/** The fragment being dragged; undefined for anything else, such as files. */
export const draggedFragmentId = (data: DataTransfer): FragmentId | undefined => {
  const id = data.getData(fragmentDragType)
  return id === '' ? undefined : id
}

/** While something is dragged over, its data cannot be read: only its types. */
export const isDraggingFragment = (data: DataTransfer | null): boolean => data?.types.includes(fragmentDragType) ?? false

export const isDraggingFiles = (data: DataTransfer | null): boolean => data?.types.includes('Files') ?? false
