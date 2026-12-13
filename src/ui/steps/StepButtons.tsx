// Undo and redo, always in sight in the header: what the keys do, a finger can do too.

import type { Steps } from './useSteps.ts'

export const StepButtons = ({ steps }: { readonly steps: Steps }) => (
  <div class="steps" role="group" aria-label="History">
    <button
      type="button"
      class="button button--icon"
      aria-label="Undo"
      title="Undo the last change (Ctrl+Z)"
      disabled={!steps.canUndo}
      onClick={steps.undo}
    >
      <TurnIcon />
    </button>
    <button
      type="button"
      class="button button--icon"
      aria-label="Redo"
      title="Redo what was undone (Ctrl+Shift+Z)"
      disabled={!steps.canRedo}
      onClick={steps.redo}
    >
      <TurnIcon mirrored />
    </button>
  </div>
)

// An arrow turning back; mirrored, turning forward.
const TurnIcon = ({ mirrored = false }: { readonly mirrored?: boolean }) => (
  <svg class={`steps__icon${mirrored ? ' steps__icon--mirrored' : ''}`} viewBox="0 0 16 16" aria-hidden="true">
    <path d="M6 3 2.5 6.5 6 10" />
    <path d="M3 6.5h6.5a3.5 3.5 0 0 1 0 7H7" />
  </svg>
)
