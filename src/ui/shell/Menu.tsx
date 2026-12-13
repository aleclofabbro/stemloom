// A few actions behind one small button: what is done seldom (export this,
// remove that) stays a press away, on a touch screen too, without a row of
// buttons in every header. A press elsewhere or Escape closes it.

import { useEffect, useRef, useState } from 'preact/hooks'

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

export const Menu = ({ label, items, opener: openerText = '⋯' }: MenuProps) => {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return undefined
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Handled here: the same press does not also close what is around the menu.
      event.preventDefault()
      setOpen(false)
      opener.current?.focus()
    }
    document.addEventListener('pointerdown', onPress)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPress)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={root} class={`menu${open ? ' is-open' : ''}`}>
      <button
        ref={opener}
        type="button"
        class="button button--icon menu__opener"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => {
          setOpen(!open)
        }}
      >
        <span aria-hidden="true">{openerText}</span>
      </button>
      {open ? (
        <div class="menu__items">
          {items.map((item) =>
            'href' in item ? (
              <a
                key={item.label}
                class="menu__item"
                href={item.href}
                target="_blank"
                rel="noreferrer"
                title={item.title}
                onClick={() => {
                  setOpen(false)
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
                title={item.title}
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false)
                  opener.current?.focus()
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
