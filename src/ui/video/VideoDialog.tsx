// The player of the video, over the page: a still picture first, then
// YouTube's frame once play is pressed, and only then. The frame is another
// origin: it cannot read this page, its storage or the API key. Closing takes
// the frame away, so the video stops, and the focus goes back where it was.

import { useEffect, useRef } from 'preact/hooks'
import { useTransport } from '../shell/transport.ts'
import poster from './poster.webp'
import { useVideo, videoEmbedUrl, videoPageUrl } from './useVideo.ts'

export const VideoDialog = () => {
  const video = useVideo()
  const transport = useTransport()
  const dialog = useRef<HTMLDialogElement>(null)
  const cameFrom = useRef<Element | null>(null)
  const open = video.player !== 'closed'
  useEffect(() => {
    if (!open) return undefined
    cameFrom.current = document.activeElement
    if (dialog.current?.open === false) dialog.current.showModal()
    return () => {
      focusBack(cameFrom.current)
    }
  }, [open])
  // One sound at a time: the video takes it from whatever plays in the app.
  const playing = video.player === 'playing'
  useEffect(() => {
    if (playing) transport.stop()
  }, [playing, transport])
  if (video.player === 'closed') return null
  return (
    <dialog
      ref={dialog}
      class="video-dialog"
      aria-labelledby="video-dialog-title"
      // The space bar is the player's here, not the transport's.
      data-space-bar="own"
      onCancel={(event) => {
        event.preventDefault()
        video.close()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        // Handled here: the same press does not also go up a level in the grid behind.
        event.preventDefault()
        video.close()
      }}
      onClick={(event) => {
        // A press on the backdrop, outside the box.
        if (event.target === event.currentTarget) video.close()
      }}
    >
      <div class="video-dialog__box">
        <div class="video-dialog__head">
          <h2 id="video-dialog-title" class="video-dialog__title">
            stemloom in two minutes
          </h2>
          <button type="button" class="button button--tonal button--small" onClick={video.close}>
            Close
          </button>
        </div>
        <div class="video-dialog__frame">
          {video.player === 'playing' ? (
            <iframe
              src={videoEmbedUrl}
              title="stemloom in two minutes: the video, on YouTube"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              // The page sends no referrer anywhere; YouTube's player refuses to play without
              // one, so this frame alone is told the origin of the app, never the full address.
              referrerpolicy="strict-origin-when-cross-origin"
              // What the player needs and no more: it cannot navigate this page.
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
            />
          ) : (
            <button ref={focusOnce} autofocus type="button" class="video-dialog__poster" aria-label="Play the video (1:50)" onClick={video.play}>
              <img src={poster} alt="" width="960" height="540" />
              <span class="video-dialog__play" aria-hidden="true">
                <span class="icon-play" />
              </span>
            </button>
          )}
        </div>
        <p class="video-dialog__note">
          {video.player === 'playing'
            ? 'Playing from YouTube (youtube-nocookie.com), in a frame that cannot read this page or your API key.'
            : 'Plays from YouTube (youtube-nocookie.com): nothing is loaded from it until you press play.'}{' '}
          <a href={videoPageUrl} target="_blank" rel="noreferrer">
            Open on YouTube<span aria-hidden="true"> ↗</span>
          </a>
        </p>
      </div>
    </dialog>
  )
}

const focusOnce = (element: HTMLButtonElement | null): void => {
  element?.focus()
}

// Back where the focus was; when that is gone (the invitation, once answered), to "?", where the video now lives.
const focusBack = (cameFrom: Element | null): void => {
  const there = cameFrom instanceof HTMLElement && cameFrom.isConnected && cameFrom !== document.body
  const target = there ? cameFrom : document.querySelector('.header [aria-label="Help"]')
  if (target instanceof HTMLElement) target.focus()
}
