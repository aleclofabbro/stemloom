// Whether the page matches a media query now, kept up to date: for the few
// places where a narrow screen changes what a control does, not only how it looks.

import { useEffect, useState } from 'preact/hooks'

/** The library leaves the side of the grid and becomes a sheet over it. Matches the breakpoint in app.css. */
export const narrowScreen = '(max-width: 899px)'

export const useMediaQuery = (query: string): boolean => {
  const [matches, setMatches] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const update = () => {
      setMatches(media.matches)
    }
    update()
    media.addEventListener('change', update)
    return () => {
      media.removeEventListener('change', update)
    }
  }, [query])
  return matches
}
