// The grid follows the song: when the playhead leaves the part of the grid in
// view, the grid turns the page and the line starts again near its left edge.
// A hand on the grid (wheel, touch, scrollbar) is left alone for a few seconds.

import type { RefObject } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { useAnimationFrame } from '../shell/useAnimationFrame.ts'

/** Marks the grid's first column, which stays put: the sections in view start where it ends. */
export const stickyColumnAttribute = 'data-sticky-column'

/** Marks the line of a playhead. */
export const playheadLineAttribute = 'data-playhead-line'

export type PageTurnInput = {
  /** Where the playhead is, across the page. */
  readonly line: number
  /** The part of the page where sections show: after the track column, up to the edge of the grid. */
  readonly view: { readonly left: number; readonly right: number }
}

// The page turns a little before the line reaches the edge, and the line lands a little after the other.
const turnBefore = 0.12
const landAfter = 24

/** How far to scroll, to the right when positive, for the playhead to be in view again; undefined while it is. */
export const pageTurnFor = ({ line, view }: PageTurnInput): number | undefined => {
  const width = view.right - view.left
  if (width <= 0) return undefined
  const landing = view.left + Math.min(landAfter, width / 4)
  const inView = line >= view.left && line <= view.right - width * turnBefore
  return inView ? undefined : line - landing
}

export type UseFollowPlayheadInput = {
  /** The element that scrolls the grid. */
  readonly scroller: RefObject<HTMLElement | null>
  readonly playing: boolean
}

// After the user moves the grid, how long the song goes on without pulling it back.
const handsOffMilliseconds = 4000
// A turn of the page is left to finish before the next is considered.
const turnMilliseconds = 450

export const useFollowPlayhead = ({ scroller, playing }: UseFollowPlayheadInput): void => {
  const waitUntil = useRef(0)
  useAnimationFrame({
    active: playing,
    draw: () => {
      const element = scroller.current
      if (element === null || performance.now() < waitUntil.current) return
      const turn = pageTurnOf(element)
      if (turn === undefined || Math.abs(turn) < 1) return
      waitUntil.current = performance.now() + turnMilliseconds
      element.scrollBy({ left: turn, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    },
  })
  useHandsOff({ scroller, waitUntil })
}

// --- one level down: the page ---------------------------------------------------------------

const pageTurnOf = (scroller: HTMLElement): number | undefined => {
  const line = scroller.querySelector(`[${playheadLineAttribute}]:not([hidden])`)
  if (line === null) return undefined
  const page = scroller.getBoundingClientRect()
  const stickyWidth = scroller.querySelector(`[${stickyColumnAttribute}]`)?.getBoundingClientRect().width ?? 0
  const turn = pageTurnFor({
    line: line.getBoundingClientRect().left,
    view: { left: page.left + stickyWidth, right: page.left + scroller.clientWidth },
  })
  // At either end of the grid there is nothing more to turn to.
  if (turn === undefined) return undefined
  const room = turn > 0 ? scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft : -scroller.scrollLeft
  return turn > 0 ? Math.min(turn, room) : Math.max(turn, room)
}

const prefersReducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

type UseHandsOffInput = { readonly scroller: RefObject<HTMLElement | null>; readonly waitUntil: { current: number } }

const useHandsOff = ({ scroller, waitUntil }: UseHandsOffInput): void => {
  useEffect(() => {
    const element = scroller.current
    if (element === null) return undefined
    const onHand = () => {
      waitUntil.current = performance.now() + handsOffMilliseconds
    }
    // A press on the scroller itself is a press on its scrollbar: a press on a cell or a button moves nothing.
    const onPress = (event: PointerEvent) => {
      if (event.target === element) onHand()
    }
    element.addEventListener('wheel', onHand, { passive: true })
    element.addEventListener('touchmove', onHand, { passive: true })
    element.addEventListener('pointerdown', onPress)
    return () => {
      element.removeEventListener('wheel', onHand)
      element.removeEventListener('touchmove', onHand)
      element.removeEventListener('pointerdown', onPress)
    }
  }, [scroller, waitUntil])
}
