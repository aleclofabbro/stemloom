// Beside a Play button: whether what it plays goes round until stopped.

type LoopToggleProps = {
  readonly looping: boolean
  /** What loops, for the screen reader: "Loop Verse". */
  readonly name: string
  readonly onToggle: () => void
}

export const LoopToggle = ({ looping, name, onToggle }: LoopToggleProps) => (
  <button
    type="button"
    class="loop-toggle"
    aria-pressed={looping}
    aria-label={`Loop ${name}`}
    title={looping ? 'Loop on: plays again and again until stopped' : 'Loop off: plays once'}
    onClick={onToggle}
  >
    <span aria-hidden="true">↻</span>
  </button>
)
