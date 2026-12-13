// Undo and redo for the whole project: every change of the grid and every
// correction in the library is a step, and Ctrl/Cmd+Z takes the last one back
// (with Shift, or Ctrl+Y, takes it again). In a field that is being typed in,
// the keys keep their own meaning: they undo the typing.

import { useEffect, useRef } from 'preact/hooks'
import { redoStep, undoStep } from '../../app/undo.ts'
import { canRedo, canUndo } from '../../domain/facts.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import type { Notice } from '../shell/notice.ts'
import { typesText } from '../shell/transport.ts'

export type Steps = {
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly undo: () => void
  readonly redo: () => void
}

export type UseStepsInput = { readonly session: ProjectSession; readonly onNotice: (notice: Notice) => void }

export const useSteps = ({ session, onNotice }: UseStepsInput): Steps => {
  // The project as it is when a step is asked for, not when its button was drawn: an "Undo" in a notice outlives a render.
  const latest = useRef(session)
  latest.current = session

  const undo = async () => {
    const { ports, project, record } = latest.current
    const undone = await undoStep({ ports, project })
    if (undone.type === 'failed') return
    record([undone.value])
    onNotice({ type: 'info', text: 'Undone.', action: { label: 'Redo', run: () => void redo() } })
  }
  const redo = async () => {
    const { ports, project, record } = latest.current
    const redone = await redoStep({ ports, project })
    if (redone.type === 'failed') return
    record([redone.value])
    onNotice({ type: 'info', text: 'Redone.', action: { label: 'Undo', run: () => void undo() } })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const step = stepKeyOf(event)
      if (step === undefined || typesText(event.target)) return
      event.preventDefault()
      void (step === 'undo' ? undo() : redo())
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return {
    canUndo: canUndo(session.project),
    canRedo: canRedo(session.project),
    undo: () => void undo(),
    redo: () => void redo(),
  }
}

export type StepKey = 'undo' | 'redo'

export type KeyPress = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

/** Ctrl or Cmd with Z undoes; with Shift+Z, or Ctrl+Y, redoes. */
export const stepKeyOf = ({ key, ctrlKey, metaKey, shiftKey, altKey }: KeyPress): StepKey | undefined => {
  if (!(ctrlKey || metaKey) || altKey) return undefined
  const letter = key.toLowerCase()
  if (letter === 'z') return shiftKey ? 'redo' : 'undo'
  return letter === 'y' && !shiftKey ? 'redo' : undefined
}
