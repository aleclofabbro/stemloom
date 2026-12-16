// Listening to one fragment at a time from the library: starting a preview
// stops the one playing. A preview can loop over the fragment's sound, edges
// of silence left out, and the loop can be switched on or off while it plays.
// It knows where it is in the buffer, and can jump elsewhere in it: the sound
// it leaves fades out as the new one fades in. The audio context is created
// on the first play, from the user's click, as browsers require.

export type PreviewPlayer = {
  readonly play: (input: PlayInput) => void
  /** On or off for the preview that plays, from where it is. */
  readonly setLoop: (loop: LoopSpan | undefined) => void
  /** Jumps to a point of the buffer that plays; inside the loop, when it loops. */
  readonly seek: (seconds: number) => PreviewSeekOutcome
  readonly stop: () => void
  /** Where the preview is in its buffer, in seconds; undefined when nothing plays. */
  readonly positionSeconds: () => number | undefined
}

/** What became of a seek: the preview plays on from there, or nothing was playing. */
export type PreviewSeekOutcome = { readonly type: 'seeking' } | { readonly type: 'stopped' }

/** Where the sound of a fragment is, in seconds: what a loop goes round. */
export type LoopSpan = { readonly startSeconds: number; readonly seconds: number }

export type PlayInput = {
  readonly buffer: AudioBuffer
  /** Over and over this span; once, the whole buffer, when undefined. */
  readonly loop: LoopSpan | undefined
  /** Where in the buffer it starts; the start of the loop, or of the buffer, when undefined. */
  readonly fromSeconds?: number | undefined
  /** Called when this preview ends by itself, not when another replaces it. */
  readonly onEnded: () => void
}

// A stop fades out this fast rather than cut the waveform.
const stopFadeSeconds = 0.015
// A seek: the sound left fades out as the new one fades in.
const crossfadeSeconds = 0.03

/** A preview under way: its nodes, and where it was in the buffer at a time of the audio clock. */
type Playing = {
  readonly source: AudioBufferSourceNode
  readonly gain: GainNode
  readonly onEnded: () => void
  /** On the audio clock, when it was at `offset`. */
  readonly since: number
  readonly offset: number
  readonly loop: LoopSpan | undefined
}

export const createPreviewPlayer = (): PreviewPlayer => {
  let context: AudioContext | undefined
  let playing: Playing | undefined

  const fadeAway = ({ source, gain }: Playing, seconds: number) => {
    if (context === undefined) return
    const at = context.currentTime
    source.onended = null
    gain.gain.cancelScheduledValues(at)
    gain.gain.setValueAtTime(gain.gain.value, at)
    gain.gain.linearRampToValueAtTime(0, at + seconds)
    source.stop(at + seconds)
  }

  const stop = () => {
    if (playing === undefined) return
    fadeAway(playing, stopFadeSeconds)
    playing = undefined
  }

  const start = ({ audio, buffer, loop, offset, fadeIn, onEnded }: StartInput): Playing => {
    const at = audio.currentTime
    const gain = new GainNode(audio, { gain: fadeIn ? 0 : 1 })
    if (fadeIn) gain.gain.linearRampToValueAtTime(1, at + crossfadeSeconds)
    gain.connect(audio.destination)
    const source = new AudioBufferSourceNode(audio, { buffer })
    loopOver({ source, loop })
    source.connect(gain)
    const next: Playing = { source, gain, onEnded, since: at, offset, loop }
    source.onended = () => {
      if (playing !== next) return
      playing = undefined
      onEnded()
    }
    source.start(at, offset)
    return next
  }

  return {
    play: ({ buffer, loop, fromSeconds, onEnded }) => {
      stop()
      context ??= new AudioContext()
      void context.resume()
      const offset = offsetIn({ buffer, loop, seconds: fromSeconds ?? loop?.startSeconds ?? 0 })
      playing = start({ audio: context, buffer, loop, offset, fadeIn: false, onEnded })
    },
    setLoop: (loop) => {
      if (playing === undefined || context === undefined) return
      // From here on the position counts with the new loop.
      const now = context.currentTime
      playing = { ...playing, since: now, offset: positionIn({ playing, time: now }), loop }
      loopOver({ source: playing.source, loop })
    },
    seek: (seconds) => {
      if (playing === undefined || context === undefined) return { type: 'stopped' }
      const { source, loop, onEnded } = playing
      const buffer = source.buffer
      if (buffer === null) return { type: 'stopped' }
      fadeAway(playing, crossfadeSeconds)
      playing = start({ audio: context, buffer, loop, offset: offsetIn({ buffer, loop, seconds }), fadeIn: true, onEnded })
      return { type: 'seeking' }
    },
    stop,
    positionSeconds: () =>
      playing === undefined || context === undefined ? undefined : positionIn({ playing, time: context.currentTime }),
  }
}

// --- one level down -------------------------------------------------------------------------------

type StartInput = {
  readonly audio: AudioContext
  readonly buffer: AudioBuffer
  readonly loop: LoopSpan | undefined
  /** Where in the buffer it starts. */
  readonly offset: number
  readonly fadeIn: boolean
  readonly onEnded: () => void
}

type LoopOverInput = { readonly source: AudioBufferSourceNode; readonly loop: LoopSpan | undefined }

const loopOver = ({ source, loop }: LoopOverInput): void => {
  source.loop = loop !== undefined
  if (loop === undefined) return
  source.loopStart = loop.startSeconds
  source.loopEnd = loop.startSeconds + loop.seconds
}

type PositionInInput = { readonly playing: Playing; readonly time: number }

// Straight on from the offset; once past the end of the loop, round it.
const positionIn = ({ playing, time }: PositionInInput): number => {
  const { since, offset, loop } = playing
  const straight = offset + Math.max(0, time - since)
  if (loop === undefined || loop.seconds <= 0) return straight
  const loopEnd = loop.startSeconds + loop.seconds
  return straight < loopEnd ? straight : loop.startSeconds + ((straight - loopEnd) % loop.seconds)
}

type OffsetInInput = { readonly buffer: AudioBuffer; readonly loop: LoopSpan | undefined; readonly seconds: number }

// Inside the buffer; inside the loop when it loops, or the source would play past it once.
const offsetIn = ({ buffer, loop, seconds }: OffsetInInput): number => {
  const [low, high] = loop === undefined ? [0, buffer.duration] : [loop.startSeconds, loop.startSeconds + loop.seconds]
  return Math.min(Math.max(seconds, low), Math.max(low, high - 1e-3))
}
