// The regions of the page a control elsewhere sends the focus to.

/** The song: where "Skip to the song" in the library lands, and where a loop chosen for a cell goes. */
export const songRegionId = 'song'

export const focusRegion = (id: string): void => {
  document.getElementById(id)?.focus()
}
