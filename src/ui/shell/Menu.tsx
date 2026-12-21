// A few actions behind one small button: what is done seldom (export this,
// remove that) stays a press away, on a touch screen too, without a row of
// buttons in every header. A press elsewhere or Escape closes it. From the
// keyboard it is a menu as on the desktop: the arrows open it and move through
// its items, Home and End jump to the ends, a letter to the next item that
// starts with it, Tab leaves it.

import { useEffect, useId, useRef, useState } from 'preact/hooks'
import { itemAfter, menuMoveOf } from './menuKeys.ts'

export type MenuAction = {
  readonly label: string
  /** Why it cannot be chosen now, or what it does, as a tooltip. */
  readonly title?: string | undefined
  readonly disabled?: boolean | undefined
  readonly onSelect: () => void
}

/** A way out of the app: a page that opens in a tab of its own. */
export type MenuLink = { readonly label: string; readonly title?: string | undefined; readonly href: string }

export type MenuItem = MenuAction | MenuLink

type MenuProps = {
  /** What the menu is for: "More for Verse". */
  readonly label: string
  readonly items: readonly MenuItem[]
  /** What the button shows, when the three dots would not say it. */
  readonly opener?: string
}

/** Closed, or open with the focus going first to one end of its items. */
type MenuState = { readonly type: 'closed' } | { readonly type: 'open'; readonly focus: 'first' | 'last' }

const closed: MenuState = { type: 'closed' }

const isDisabled = (item: MenuItem): boolean => !('href' in item) && item.disabled === true

export const Menu = ({ label, items, opener: openerText = '⋯' }: MenuProps) => {
  const [state, setState] = useState<MenuState>(closed)
  const open = state.type === 'open'
  const itemsId = `${useId()}-items`
  const root = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const itemElements = (): readonly HTMLElement[] =>
    Array.from(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
  const close = ({ refocus }: { readonly refocus: boolean }) => {
    setState(closed)
    if (refocus) opener.current?.focus()
  }
  useEffect(() => {
    if (state.type !== 'open') return
    const elements = itemElements()
    elements[state.focus === 'first' ? 0 : elements.length - 1]?.focus()
  }, [state])
  useEffect(() => {
    if (!open) return undefined
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) setState(closed)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Handled here: the same press does not also close what is around the menu.
      event.preventDefault()
      close({ refocus: true })
    }
    document.addEventListener('pointerdown', onPress)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPress)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const onItemsKey = (event: KeyboardEvent) => {
    if (event.key === 'Tab') {
      // The focus moves on as Tab would take it; the menu is not left open behind it.
      setState(closed)
      return
    }
    const elements = itemElements()
    const current = elements.findIndex((element) => element === document.activeElement)
    if (event.key === ' ' && current >= 0) {
      // A link takes Enter by itself; Space chooses it too, as it does a button.
      event.preventDefault()
      elements[current]?.click()
      return
    }
    const move = menuMoveOf(event.key)
    if (move === undefined || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    const next = itemAfter({
      move,
      current: current >= 0 ? current : undefined,
      labels: elements.map((element) => element.textContent),
    })
    if (next !== undefined) elements[next]?.focus()
  }
  return (
    <div ref={root} class={`menu${open ? ' is-open' : ''}`}>
      <button
        ref={opener}
        type="button"
        class="button button--icon menu__opener"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? itemsId : undefined}
        aria-label={label}
        title={label}
        onClick={() => {
          setState(open ? closed : { type: 'open', focus: 'first' })
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          setState({ type: 'open', focus: event.key === 'ArrowDown' ? 'first' : 'last' })
        }}
      >
        <span aria-hidden="true">{openerText}</span>
      </button>
      {open ? (
        <div ref={list} id={itemsId} class="menu__items" role="menu" aria-label={label} onKeyDown={onItemsKey}>
          {items.map((item) =>
            'href' in item ? (
              <a
                key={item.label}
                class="menu__item"
                role="menuitem"
                tabIndex={-1}
                href={item.href}
                target="_blank"
                rel="noreferrer"
                title={item.title}
                onClick={() => {
                  setState(closed)
                }}
              >
                {item.label}
                <span aria-hidden="true">↗</span>
              </a>
            ) : (
              <button
                key={item.label}
                type="button"
                class="menu__item"
                role="menuitem"
                tabIndex={-1}
                title={item.title}
                // Still reachable with the arrows, so its tooltip says why it cannot be chosen.
                aria-disabled={isDisabled(item) ? true : undefined}
                onClick={() => {
                  if (isDisabled(item)) return
                  close({ refocus: true })
                  item.onSelect()
                }}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  )
}
