// How the keyboard moves through the items of a menu, as menus of the desktop
// do: arrows go round, Home and End jump to the ends, a letter goes to the
// next item that starts with it.

export type MenuMove =
  | { readonly type: 'first' }
  | { readonly type: 'last' }
  | { readonly type: 'next' }
  | { readonly type: 'previous' }
  | { readonly type: 'letter'; readonly letter: string }

/** The move a key asks for inside an open menu; undefined for any other key. */
export const menuMoveOf = (key: string): MenuMove | undefined => {
  switch (key) {
    case 'ArrowDown':
      return { type: 'next' }
    case 'ArrowUp':
      return { type: 'previous' }
    case 'Home':
      return { type: 'first' }
    case 'End':
      return { type: 'last' }
    default:
      return key.length === 1 && key.trim() !== '' ? { type: 'letter', letter: key.toLowerCase() } : undefined
  }
}

/**
 * The item that takes the focus after a move, by its place among the labels;
 * `current` is the item that has it now, undefined when none does. A letter no
 * label starts with leaves the focus where it is.
 */
export const itemAfter = ({
  move,
  current,
  labels,
}: {
  readonly move: MenuMove
  readonly current: number | undefined
  readonly labels: readonly string[]
}): number | undefined => {
  const count = labels.length
  if (count === 0) return undefined
  switch (move.type) {
    case 'first':
      return 0
    case 'last':
      return count - 1
    case 'next':
      return current === undefined ? 0 : (current + 1) % count
    case 'previous':
      return current === undefined ? count - 1 : (current - 1 + count) % count
    case 'letter': {
      const from = current ?? -1
      const ahead = Array.from({ length: count }, (_, step) => (from + 1 + step) % count)
      return ahead.find((place) => labels[place]?.toLowerCase().startsWith(move.letter) === true) ?? current
    }
  }
}
