// Tips: one sentence each, said once, at the moment it is of use. Never a
// tour: a tip waits for its moment, shows on a line of its own, and leaves
// when dismissed or when the next moment comes. Here is what is pure in that:
// which tips there are, what each says, and which one shows.

export const tipIds = ['song', 'nested', 'space', 'place', 'repeat', 'undo', 'guess', 'render'] as const

export type TipId = (typeof tipIds)[number]

/** How this device undoes from the keyboard, if it has one to speak of. */
export type UndoKeys = 'ctrl' | 'cmd' | 'none'

export type TipTextInput = { readonly id: TipId; readonly undoKeys: UndoKeys }

export const tipText = ({ id, undoKeys }: TipTextInput): string => {
  switch (id) {
    case 'song':
      return "Each cell is a loop, repeated along its section and fitted to that section's tempo and key."
    case 'nested':
      return 'A Nested section is a whole grid inside one cell: Open zooms in, the path at the top comes back.'
    case 'space':
      return 'The space bar stops and restarts whatever played last: the song, a section or a loop in the library.'
    case 'place':
      return 'To fill cells without dragging, press To grid on a loop in the library, then the cells it goes in.'
    case 'repeat':
      return 'To play a section several times in a row, choose Repeat ×2 in its ⋯ menu: it stays one section to edit.'
    case 'undo':
      return `Every change is a step you can take back: ${undoKeysText[undoKeys]}the arrows at the top.`
    case 'guess':
      return "Set a ? tempo or a Key? in the library: until then a cell guesses the tempo from the loop's length and leaves its key alone."
    case 'render':
      return 'Render with ElevenMusic has the model play the whole song again, with real transitions between sections; without a key it makes a free preview.'
  }
}

const undoKeysText: Readonly<Record<UndoKeys, string>> = { ctrl: 'Ctrl+Z, or ', cmd: '⌘Z, or ', none: '' }

// --- which one shows -----------------------------------------------------------------------------

export type Tips = {
  /** Shown at least once on this device: never offered again, until asked to. */
  readonly seen: readonly TipId[]
  /** In view now, and since when (milliseconds). */
  readonly showing: { readonly id: TipId; readonly since: number } | undefined
  /** Their moment came while another was being read. */
  readonly waiting: readonly TipId[]
}

export const tipsFrom = (seen: readonly TipId[]): Tips => ({ seen, showing: undefined, waiting: [] })

/** Long enough in view to have been read: the next one may take its place. */
export const readingMs = 8000

export type TipOfferInput = { readonly tips: Tips; readonly id: TipId; readonly now: number }

/**
 * The moment of a tip has come. One never seen waits its turn; the turn passes
 * when nothing shows, or when what shows has had the time to be read.
 */
export const offerTip = ({ tips, id, now }: TipOfferInput): Tips => {
  const known = tips.seen.includes(id) || tips.waiting.includes(id)
  const waiting = known ? tips.waiting : [...tips.waiting, id]
  const read = tips.showing === undefined || now - tips.showing.since >= readingMs
  return read ? showNext({ tips: { ...tips, waiting }, now }) : { ...tips, waiting }
}

export type TipDismissInput = { readonly tips: Tips; readonly now: number }

/** "Got it": the tip leaves, and the next one waiting, if any, takes its place. */
export const dismissTip = ({ tips, now }: TipDismissInput): Tips => showNext({ tips: { ...tips, showing: undefined }, now })

/** "Show tips again": all of them are new once more. */
export const forgetTips = (): Tips => tipsFrom([])

// A tip counts as seen from the moment it shows: a reload does not bring it back.
const showNext = ({ tips, now }: TipDismissInput): Tips => {
  const [next, ...waiting] = tips.waiting
  if (next === undefined) return tips
  return { seen: [...tips.seen, next], showing: { id: next, since: now }, waiting }
}

// --- moments that choose among tips --------------------------------------------------------------

/** After the song stops: first how to change it, then, the next time, what Render is for. */
export const tipAfterListening = (seen: readonly TipId[]): TipId => (seen.includes('place') ? 'render' : 'place')

/** After an edit of the grid: a new section is the moment for repeats, anything else for undo. */
export const tipAfterEdit = (editType: string): TipId =>
  editType === 'add_section' || editType === 'duplicate_section' ? 'repeat' : 'undo'
