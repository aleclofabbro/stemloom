// Where the view is in the song, kept in the address: the browser's Back
// goes up out of a nested section, a reload stays inside it. The path is
// written after the "#", a step per level: "#/section:track/section:track".

import { useEffect, useState } from 'preact/hooks'
import type { GridPath, GridStep } from '../../domain/grid.ts'

const stepSeparator = '/'
const cellSeparator = ':'

/** Empty for the song itself: the address then has no "#" at all. */
export const hashOfPath = (path: GridPath): string =>
  path.length === 0
    ? ''
    : `#${path.map(({ sectionId, trackId }) => `${stepSeparator}${encodeURIComponent(sectionId)}${cellSeparator}${encodeURIComponent(trackId)}`).join('')}`

/** The path a hash names; the song for anything that is not one. Whether it leads somewhere is for the song to say. */
export const pathOfHash = (hash: string): GridPath => {
  const steps = hash.replace(/^#/, '').split(stepSeparator).slice(1).map(stepOf)
  return steps.every((step) => step !== undefined) ? steps : []
}

const stepOf = (text: string): GridStep | undefined => {
  const [sectionId, trackId, ...more] = text.split(cellSeparator).map(decoded)
  return sectionId === undefined || trackId === undefined || sectionId === '' || trackId === '' || more.length > 0
    ? undefined
    : { sectionId, trackId }
}

// A "%" that encodes nothing would throw: such a hash names no path.
const decoded = (text: string): string | undefined => {
  try {
    return decodeURIComponent(text)
  } catch {
    return undefined
  }
}

export type GridPathInUrl = {
  readonly path: GridPath
  /** Goes to another level: a new entry in the browser's history. */
  readonly go: (path: GridPath) => void
}

export const useGridPathInUrl = (): GridPathInUrl => {
  const [path, setPath] = useState(() => pathOfHash(location.hash))
  useEffect(() => {
    const onMove = () => {
      setPath(pathOfHash(location.hash))
    }
    window.addEventListener('popstate', onMove)
    window.addEventListener('hashchange', onMove)
    return () => {
      window.removeEventListener('popstate', onMove)
      window.removeEventListener('hashchange', onMove)
    }
  }, [])
  return {
    path,
    go: (next) => {
      const hash = hashOfPath(next)
      if (hash !== location.hash) history.pushState(null, '', hash === '' ? `${location.pathname}${location.search}` : hash)
      setPath(next)
    },
  }
}
