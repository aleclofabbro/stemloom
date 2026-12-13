// Listening to one fragment at a time from the library: starting a preview
// stops the one playing. A preview can loop over the fragment's sound, edges
// of silence left out, and the loop can be switched on or off while it plays.
// The audio context is created on the first play, from the user's click, as
// browsers require.

export type PreviewPlayer = {
  readonly play: (input: PlayInput) => void
  /** On or off for the preview that plays, from where it is. */
  readonly setLoop: (loop: LoopSpan | undefined) => void
  readonly stop: () => void
}

/** Where the sound of a fragment is, in seconds: what a loop goes round. */
export type LoopSpan = { readonly startSeconds: number; readonly seconds: number }

export type PlayInput = {
  readonly buffer: AudioBuffer
  /** Over and over this span; once, the whole buffer, when undefined. */
  readonly loop: LoopSpan | undefined
  /** Called when this preview ends by itself, not when another replaces it. */
  readonly onEnded: () => void
}

// A stop fades out this fast rather than cut the waveform.
const stopFadeSeconds = 0.015

type Playing = { readonly source: AudioBufferSourceNode; readonly gain: GainNode }

export const createPreviewPlayer = (): PreviewPlayer => {
  let context: AudioContext | undefined
  let playing: Playing | undefined
  const stop = () => {
    if (playing === undefined || context === undefined) return
    const { source, gain } = playing
    const at = context.currentTime
    source.onended = null
    gain.gain.setValueAtTime(1, at)
    gain.gain.linearRampToValueAtTime(0, at + stopFadeSeconds)
    source.stop(at + stopFadeSeconds)
    playing = undefined
  }
  return {
    play: ({ buffer, loop, onEnded }) => {
      stop()
      context ??= new AudioContext()
      void context.resume()
      const gain = new GainNode(context)
      gain.connect(context.destination)
      const source = new AudioBufferSourceNode(context, { buffer })
      loopOver({ source, loop })
      source.connect(gain)
      source.onended = () => {
        playing = undefined
        onEnded()
      }
      source.start(0, loop?.startSeconds ?? 0)
      playing = { source, gain }
    },
    setLoop: (loop) => {
      if (playing !== undefined) loopOver({ source: playing.source, loop })
    },
    stop,
  }
}

type LoopOverInput = { readonly source: AudioBufferSourceNode; readonly loop: LoopSpan | undefined }

const loopOver = ({ source, loop }: LoopOverInput): void => {
  source.loop = loop !== undefined
  if (loop === undefined) return
  source.loopStart = loop.startSeconds
  source.loopEnd = loop.startSeconds + loop.seconds
}
