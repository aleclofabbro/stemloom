// Types for the part of Signalsmith Stretch (MIT, v1.3.2) this app uses; the
// package ships none. See its README for the full interface.

declare module 'signalsmith-stretch' {
  /** A change on the node's timeline; fields left out keep their value. */
  export type StretchSchedule = {
    /** Context time of the change, in seconds. The node makes up for its own latency. */
    readonly output?: number
    readonly active?: boolean
    /** Position in the input buffers, in seconds. */
    readonly input?: number
    readonly rate?: number
    readonly semitones?: number
    /** Keeps the formants where they were when the pitch moves: a voice stays the same voice. */
    readonly formantCompensation?: boolean
  }

  export type StretchNode = AudioWorkletNode & {
    /** Appends input audio, one array per channel. */
    readonly addBuffers: (buffers: readonly Float32Array[]) => Promise<number>
    readonly schedule: (change: StretchSchedule) => Promise<unknown>
  }

  type CreateStretchNode = {
    (context: BaseAudioContext, options?: AudioWorkletNodeOptions): Promise<StretchNode>
    /** Where the worklet module is loaded from; a blob: URL of its own source when unset. */
    moduleUrl?: string
  }

  const SignalsmithStretch: CreateStretchNode
  export default SignalsmithStretch
}
