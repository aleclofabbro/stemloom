import type { ComponentChildren } from 'preact'

type HeaderProps = { readonly children: ComponentChildren }

export const Header = ({ children }: HeaderProps) => (
  <header class="header">
    <div class="brand">
      <span class="brand__mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span class="brand__name">
        stem<span>loom</span>
      </span>
    </div>
    <div class="header__actions">{children}</div>
  </header>
)
