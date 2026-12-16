// Shift+click moves the cursor, wherever time runs across the screen: a
// cell, the overview, a waveform. A plain click keeps its own use (open,
// bring into view, select), so the gesture never takes one away.

/** Shift held, and no other key: a press that moves the cursor. */
export const isSeekClick = (event: MouseEvent): boolean =>
  event.shiftKey && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.altKey

/** How far across the element the press was, from 0 (its left edge) to 1 (its right). */
export const fractionAcross = ({ element, clientX }: { readonly element: Element; readonly clientX: number }): number => {
  const box = element.getBoundingClientRect()
  return box.width <= 0 ? 0 : Math.min(Math.max((clientX - box.left) / box.width, 0), 1)
}

/** On the press, before the click: shift would otherwise stretch a text selection to where it lands. */
export const keepSelectionOnSeek = (event: MouseEvent): void => {
  if (isSeekClick(event)) event.preventDefault()
}

/** Said wherever the gesture is offered. */
export const seekHint = 'Shift+click: play from here'
