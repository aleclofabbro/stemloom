// Listening to one fragment at a time from the library: starting a preview
// stops the one playing. The audio context is created on the first play, from
// the user's click, as browsers require.

export type PreviewPlayer = {
  readonly play: (input: PlayInput) => void
  readonly stop: () => void
}

export type PlayInput = {
  readonly buffer: AudioBuffer
  /** Called when this preview ends by itself, not when another replaces it. */
  readonly onEnded: () => void
}

export const createPreviewPlayer = (): PreviewPlayer => {
  let context: AudioContext | undefined
  let playing: AudioBufferSourceNode | undefined
  const stop = () => {
    if (playing === undefined) return
    playing.onended = null
    playing.stop()
    playing = undefined
  }
  return {
    play: ({ buffer, onEnded }) => {
      stop()
      context ??= new AudioContext()
      void context.resume()
      const source = new AudioBufferSourceNode(context, { buffer })
      source.connect(context.destination)
      source.onended = () => {
        playing = undefined
        onEnded()
      }
      source.start()
      playing = source
    },
    stop,
  }
}
