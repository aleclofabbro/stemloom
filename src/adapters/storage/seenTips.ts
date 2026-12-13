// The tips already shown on this device: a short list in localStorage, apart
// from the project, so that opening another project does not bring them back.

import { tipIds, type TipId } from '../../domain/tips.ts'

export type SeenTips = {
  readonly read: () => readonly TipId[]
  readonly write: (seen: readonly TipId[]) => void
}

const itemName = 'stemloom.tips-seen'

export const createSeenTips = (storage: Pick<Storage, 'getItem' | 'setItem'>): SeenTips => ({
  read: () => seenTipsOf(storage.getItem(itemName)),
  write: (seen) => {
    storage.setItem(itemName, JSON.stringify(seen))
  },
})

/** What the stored text says, as far as it can be trusted: anything else reads as nothing seen. */
export const seenTipsOf = (text: string | null): readonly TipId[] => {
  if (text === null) return []
  try {
    const value: unknown = JSON.parse(text)
    return Array.isArray(value) ? tipIds.filter((id) => value.includes(id)) : []
  } catch {
    return []
  }
}
