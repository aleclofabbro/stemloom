// Which sections of the grid are on screen, and bringing one there: what the
// overview above the grid needs to say "this is the part you are looking at".

import type { RefObject } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { SectionId } from '../../domain/grid.ts'
import { stickyColumnAttribute } from './followPlayhead.ts'

/** Marks the head of a section's column with the section's id. */
export const sectionColumnAttribute = 'data-section-column'

export type Span = { readonly left: number; readonly right: number }

/** True when at least half of the column shows inside the view. */
export const showsInView = ({ column, view }: { readonly column: Span; readonly view: Span }): boolean => {
  const shown = Math.min(column.right, view.right) - Math.max(column.left, view.left)
  return shown >= (column.right - column.left) / 2
}

export type SectionsInView = {
  readonly inView: ReadonlySet<SectionId>
  /** Scrolls the grid until the section's column starts right after the track column. */
  readonly show: (sectionId: SectionId) => void
}

export type UseSectionsInViewInput = {
  readonly scroller: RefObject<HTMLElement | null>
  /** The sections of the grid, in order: the view is measured again when they change. */
  readonly sectionIds: readonly SectionId[]
}

export const useSectionsInView = ({ scroller, sectionIds }: UseSectionsInViewInput): SectionsInView => {
  const [inView, setInView] = useState<ReadonlySet<SectionId>>(new Set(sectionIds))
  const order = sectionIds.join(' ')
  useEffect(() => {
    const element = scroller.current
    if (element === null) return undefined
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const seen = sectionsShownIn(element)
        setInView((before) => (sameSet(before, seen) ? before : seen))
      })
    }
    measure()
    element.addEventListener('scroll', measure, { passive: true })
    const resizes = new ResizeObserver(measure)
    resizes.observe(element)
    return () => {
      cancelAnimationFrame(frame)
      element.removeEventListener('scroll', measure)
      resizes.disconnect()
    }
  }, [scroller, order])
  return {
    inView,
    show: (sectionId) => {
      const element = scroller.current
      const column = element === null ? undefined : columnsOf(element).find(({ id }) => id === sectionId)
      if (element === null || column === undefined) return
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      element.scrollBy({ left: column.span.left - viewOf(element).left, behavior: reduced ? 'auto' : 'smooth' })
    },
  }
}

// --- one level down: measuring the page ------------------------------------------------------

type Column = { readonly id: SectionId; readonly span: Span }

const columnsOf = (scroller: HTMLElement): readonly Column[] =>
  [...scroller.querySelectorAll(`[${sectionColumnAttribute}]`)].map((head) => {
    const { left, right } = head.getBoundingClientRect()
    return { id: head.getAttribute(sectionColumnAttribute) ?? '', span: { left, right } }
  })

// Sections show after the track column, which stays put.
const viewOf = (scroller: HTMLElement): Span => {
  const page = scroller.getBoundingClientRect()
  const stickyWidth = scroller.querySelector(`[${stickyColumnAttribute}]`)?.getBoundingClientRect().width ?? 0
  return { left: page.left + stickyWidth, right: page.left + scroller.clientWidth }
}

const sectionsShownIn = (scroller: HTMLElement): ReadonlySet<SectionId> => {
  const view = viewOf(scroller)
  return new Set(
    columnsOf(scroller)
      .filter(({ span }) => showsInView({ column: span, view }))
      .map(({ id }) => id),
  )
}

const sameSet = (one: ReadonlySet<SectionId>, other: ReadonlySet<SectionId>): boolean =>
  one.size === other.size && [...one].every((id) => other.has(id))
