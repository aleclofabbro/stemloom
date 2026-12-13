// The grid renderer as the browser runs it: loops come from the decoded clips,
// tempo and key changes from Signalsmith Stretch.

import { channelsOf, clipSampleRate, type BrowserClips } from './browserClips.ts'
import { createGridRenderer, type GridRenderer, type LoopAudio } from './gridRenderer.ts'
import { stretchWithSignalsmith } from './signalsmithStretch.ts'

export type CreateBrowserGridRendererInput = { readonly clips: Pick<BrowserClips, 'clipOf'> }

export const createBrowserGridRenderer = ({ clips }: CreateBrowserGridRendererInput): GridRenderer =>
  createGridRenderer({
    loopAudioOf: async (audioId): Promise<LoopAudio> => {
      const outcome = await clips.clipOf(audioId)
      if (outcome.type !== 'decoded') return outcome
      const { buffer, audible } = outcome.clip
      return { type: 'decoded', channels: channelsOf(buffer), audibleStartSeconds: audible.startSeconds }
    },
    stretch: stretchWithSignalsmith,
    sampleRate: clipSampleRate,
  })
