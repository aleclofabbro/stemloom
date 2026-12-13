// The video of the app (1:50, on YouTube): an invitation made once, on the
// start screen, and a player that opens over the page. Nothing is asked of
// YouTube until the player is told to play.

import { createContext } from 'preact'
import { useContext, useMemo, useState } from 'preact/hooks'
import { createVideoInvite, type VideoInvite } from '../../adapters/storage/videoInvite.ts'

export const videoId = 'Op7f7E9ur6g'

/** The page of the video, for who would rather watch it there. */
export const videoPageUrl = `https://youtu.be/${videoId}`

/** YouTube's player without cookies until it plays; it starts at once, since it loads on a press. */
export const videoEmbedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`

/** Closed; open on a still picture, with nothing loaded; or playing, in YouTube's frame. */
export type VideoPlayer = 'closed' | 'poster' | 'playing'

export type VideoControls = {
  readonly invite: VideoInvite
  readonly player: VideoPlayer
  /** "Not now", or the song has started: the invitation does not come back. */
  readonly answerInvite: () => void
  /** Opens the player: on the poster, or playing when the press already said "watch". */
  readonly open: (player: 'poster' | 'playing') => void
  readonly play: () => void
  readonly close: () => void
}

export const useVideoState = (): VideoControls => {
  const storage = useMemo(() => createVideoInvite(localStorage), [])
  const [invite, setInvite] = useState<VideoInvite>(storage.read)
  const [player, setPlayer] = useState<VideoPlayer>('closed')
  return useMemo(() => {
    const answerInvite = () => {
      storage.answer()
      setInvite('answered')
    }
    return {
      invite,
      player,
      answerInvite,
      open: (next) => {
        // Who opens the video, from wherever, has answered the invitation.
        answerInvite()
        setPlayer(next)
      },
      play: () => {
        setPlayer('playing')
      },
      close: () => {
        setPlayer('closed')
      },
    }
  }, [invite, player, storage])
}

const noVideo: VideoControls = {
  invite: 'answered',
  player: 'closed',
  answerInvite: () => undefined,
  open: () => undefined,
  play: () => undefined,
  close: () => undefined,
}

export const VideoContext = createContext<VideoControls>(noVideo)

export const useVideo = (): VideoControls => useContext(VideoContext)
