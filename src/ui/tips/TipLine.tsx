// The tip in view, on a line of its own between the toolbar and the grid: it
// takes no focus and covers nothing. A screen reader hears it as a status;
// "Got it" sends it away for good.

import { tipText } from '../../domain/tips.ts'
import { undoKeysHere, useTips } from './useTips.ts'

export const TipLine = () => {
  const tips = useTips()
  if (tips.showing === undefined) return null
  return (
    <div class="tip">
      {/* Keyed by the tip: the next one is a new status, announced in its turn. */}
      <p key={tips.showing} class="tip__text" role="status">
        <span class="tip__label">Tip</span>{' '}
        {tipText({ id: tips.showing, undoKeys: undoKeysHere() })}
      </p>
      <button type="button" class="button button--tonal button--small" aria-label="Got it: dismiss this tip" onClick={tips.dismiss}>
        Got it
      </button>
    </div>
  )
}
