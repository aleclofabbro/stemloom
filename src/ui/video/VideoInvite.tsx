// The invitation to the video, made once on the start screen: a small card in
// a corner (a line above the start on a phone) that takes no focus and covers
// no control, so the press that starts a song stays one press away. It leaves
// for good when answered, and when a song starts: from then on the video is
// under "?". The picture is a file of the app: nothing comes from YouTube here.

import { useEffect, useRef } from 'preact/hooks'
import poster from './poster.webp'
import { useVideo } from './useVideo.ts'

/** `waiting`: a tip is in view, and one thing at a time asks to be read. */
type VideoInviteProps = { readonly waiting: boolean }

export const VideoInvite = ({ waiting }: VideoInviteProps) => {
  const video = useVideo()
  // Leaving the start screen with the invitation in view is an answer too: it had its moment.
  const answer = useRef(video.answerInvite)
  answer.current = video.answerInvite
  const offered = video.invite === 'offered'
  useEffect(() => {
    if (!offered) return undefined
    return () => {
      answer.current()
    }
  }, [offered])
  if (!offered || waiting) return null
  return (
    <aside class="video-invite" aria-labelledby="video-invite-title">
      <button
        type="button"
        class="video-invite__poster"
        aria-label="Watch the video (1:50)"
        onClick={() => {
          video.open('playing')
        }}
      >
        <img src={poster} alt="" width="960" height="540" />
        <span class="video-invite__play" aria-hidden="true">
          <span class="icon-play" />
        </span>
      </button>
      <p id="video-invite-title" class="video-invite__title">
        New here? See stemloom in two minutes
      </p>
      <p class="video-invite__note hint">A 1:50 video, played from YouTube only if you ask. Later it is under ? at the top.</p>
      <div class="video-invite__actions">
        <button
          type="button"
          class="button button--soft button--small"
          onClick={() => {
            video.open('playing')
          }}
        >
          <span class="icon-play" aria-hidden="true" />
          Watch
        </button>
        <button type="button" class="button button--tonal button--small" aria-label="Not now: dismiss the video" onClick={video.answerInvite}>
          Not now
        </button>
      </div>
    </aside>
  )
}
