// The dialog of "Render with ElevenMusic": what will happen and what it
// should cost, before anything is spent; then the steps as they go; then the
// result, to play (from any point of its waveform, by shift+click) and
// download, or what went wrong in plain words.

import { useEffect, useRef } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { RenderStage } from '../../app/renderSong.ts'
import { creditsPerMinute } from '../../domain/songRender.ts'
import { formatClock } from '../format.ts'
import { SeekableWaveform } from '../waveform/SeekableWaveform.tsx'
import { explainLeftJoints, explainRenderProblem, explainRenderSource, explainRequestError } from '../messages.ts'
import type { RenderedResult, RenderOffer, SongRender } from './useSongRender.ts'

type RenderDialogProps = {
  readonly render: SongRender
  /** Where the result's waveform is read from. */
  readonly clips: BrowserClips
}

export const RenderDialog = ({ render, clips }: RenderDialogProps) => {
  const { state } = render
  const dialog = useRef<HTMLDialogElement>(null)
  const open = state.type !== 'closed'
  useEffect(() => {
    if (open && dialog.current?.open === false) dialog.current.showModal()
  }, [open])
  if (state.type === 'closed') return null
  return (
    <dialog
      ref={dialog}
      class="render-dialog"
      aria-labelledby="render-dialog-title"
      // Closed by this app only: never while a paid request runs.
      onCancel={(event) => {
        event.preventDefault()
        render.close()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        // Handled here: the same press does not also go up a level in the grid behind.
        event.preventDefault()
        render.close()
      }}
      onClick={(event) => {
        // A press on the backdrop, outside the box.
        if (event.target === event.currentTarget) render.close()
      }}
    >
      <div class="render-dialog__box">
        <h2 id="render-dialog-title" class="render-dialog__title">
          Render with ElevenMusic
          {titleTagOf(state) === undefined ? null : <span class="render-dialog__tag">{titleTagOf(state)}</span>}
        </h2>
        {state.type === 'offering' ? <Offer offer={state.offer} render={render} /> : null}
        {state.type === 'running' ? <Running offer={state.offer} stage={state.stage} /> : null}
        {state.type === 'ready' ? <Ready result={state.result} playing={state.playing} render={render} clips={clips} /> : null}
        {state.type === 'failed' ? (
          <>
            <div class="status status--failed" role="alert">
              <strong>{explainRequestError(state.error).title}</strong>
              <span>{explainRequestError(state.error).detail}</span>
              <span>{explainSpent({ offer: state.offer, stage: state.stage })}</span>
            </div>
            <div class="render-dialog__actions">
              <button type="button" class="button button--tonal" onClick={render.close}>
                Close
              </button>
              <button type="button" class="button button--soft" onClick={render.accept}>
                Try again
              </button>
            </div>
          </>
        ) : null}
      </div>
    </dialog>
  )
}

const titleTagOf = (state: SongRender['state']): string | undefined => {
  const renderer = state.type === 'ready' ? state.result.renderer : state.type === 'closed' ? undefined : state.offer.renderer
  return renderer === 'preview' ? 'Free preview' : undefined
}

// --- before: the offer ---------------------------------------------------------------------------

type OfferProps = { readonly offer: RenderOffer; readonly render: SongRender }

const Offer = ({ offer, render }: OfferProps) => {
  if (offer.plan.type === 'failed')
    return (
      <>
        <p class="render-dialog__text">{explainRenderProblem(offer.plan.error)}</p>
        <div class="render-dialog__actions">
          <button ref={focusOnce} autofocus type="button" class="button button--tonal" onClick={render.close}>
            Close
          </button>
        </div>
      </>
    )
  const plan = offer.plan.value
  const left = explainLeftJoints(plan.leftJoints)
  const joints = plan.transitions + plan.leftJoints.length
  const paid = offer.credits !== undefined
  return (
    <>
      <dl class="render-facts numeric">
        <Fact term="From" value={`${offer.from} · ${formatClock(plan.totalMs / 1000)} · ${String(offer.sections)} sections`} />
        <Fact
          term="Transitions"
          value={`${String(plan.transitions)} of ${String(joints)} ${joints === 1 ? 'joint' : 'joints'}, 3 s each, across the joint`}
        />
        <Fact term={offer.credits === undefined ? 'Cost' : 'Estimated cost'} value={costOf(offer)} />
      </dl>
      {left === undefined ? null : <p class="render-dialog__note">{left}</p>}
      {offer.renderer === 'elevenmusic' ? (
        <>
          <p class="render-dialog__warning" role="note">
            <strong>The model plays the whole song again.</strong> It is not your mix with only the joints retouched: sounds
            and rhythm are kept, the audio itself is new from the first bar to the last.
          </p>
          <p class="render-dialog__note">
            The cost is an estimate: about {creditsPerMinute} credits per minute of music, once for uploading the mix and
            once for composing. The API does not say what it charged. The mix goes to ElevenLabs as you hear it now: muted
            tracks are left out.
          </p>
        </>
      ) : (
        <p class="render-dialog__warning" role="note">
          <strong>This is not ElevenMusic.</strong> With no API key in use you get a stand-in made in this browser: your mix,
          faded at each joint, to see how the feature works. Enter a key (top right) and the model plays the whole song
          again, with real transitions.
        </p>
      )}
      <div class="render-dialog__actions">
        {/* Where credits are spent the way out has the focus: a stray Enter spends nothing. */}
        <button ref={paid ? focusOnce : null} autofocus={paid} type="button" class="button button--tonal" onClick={render.close}>
          Cancel
        </button>
        <button ref={paid ? null : focusOnce} autofocus={!paid} type="button" class="button button--primary" onClick={render.accept}>
          {offer.credits === undefined ? 'Render preview' : `Render · ~${formatCredits(offer.credits.total)} credits`}
        </button>
      </div>
    </>
  )
}

const costOf = ({ credits }: RenderOffer): string =>
  credits === undefined
    ? 'Free: nothing is sent'
    : `~${formatCredits(credits.total)} credits (upload ~${formatCredits(credits.upload)} + composition ~${formatCredits(credits.compose)})`

const formatCredits = (credits: number): string => credits.toLocaleString('en-US')

const Fact = ({ term, value }: { readonly term: string; readonly value: string }) => (
  <div class="render-facts__row">
    <dt>{term}</dt>
    <dd>{value}</dd>
  </div>
)

// --- during: the steps ---------------------------------------------------------------------------

const stages: readonly RenderStage[] = ['preparing', 'uploading', 'composing']

const stageText = (offer: RenderOffer): Readonly<Record<RenderStage, string>> =>
  offer.renderer === 'elevenmusic'
    ? {
        preparing: 'Preparing the mix in this browser',
        uploading: 'Uploading the mix to ElevenMusic',
        composing: 'Composing: the model plays the song again. This can take a minute',
      }
    : {
        preparing: 'Preparing the mix in this browser',
        uploading: 'Handing the mix to the preview (nothing is sent)',
        composing: 'Fading the joints',
      }

type RunningProps = { readonly offer: RenderOffer; readonly stage: RenderStage }

const Running = ({ offer, stage }: RunningProps) => {
  const at = stages.indexOf(stage)
  const text = stageText(offer)
  return (
    <div class="render-running" role="status">
      <ol class="render-steps">
        {stages.map((each, index) => (
          <li key={each} class={`render-steps__step${index < at ? ' is-done' : index === at ? ' is-current' : ''}`}>
            {index === at ? <span class="spinner" aria-hidden="true" /> : <span class="render-steps__mark" aria-hidden="true" />}
            {text[each]}
            {index === at ? '…' : ''}
          </li>
        ))}
      </ol>
      <p class="render-dialog__note">Keep this tab open until it is done.</p>
    </div>
  )
}

// --- after: the result -----------------------------------------------------------------------------

type ReadyProps = {
  readonly result: RenderedResult
  readonly playing: boolean
  readonly render: SongRender
  readonly clips: BrowserClips
}

const Ready = ({ result, playing, render, clips }: ReadyProps) => (
  <>
    <p class="status status--done" role="status">
      Ready: {result.fragment.name}, {formatClock(result.fragment.audio.audibleSeconds)}
    </p>
    <div class="render-wave">
      <SeekableWaveform
        audioId={result.fragment.audio.id}
        clips={clips}
        playing={playing}
        positionSeconds={render.positionSeconds}
        onSeek={render.seek}
      />
    </div>
    <div class="render-result">
      <button ref={focusOnce} autofocus type="button" class="button button--primary" onClick={render.togglePlay}>
        <span class={playing ? 'icon-stop' : 'icon-play'} aria-hidden="true" />
        {playing ? 'Stop' : 'Play'}
      </button>
      <button type="button" class="button button--tonal" onClick={render.download}>
        Download {result.fragment.audio.format.toUpperCase()}
      </button>
    </div>
    <p class="render-dialog__note">
      In the library as “{result.fragment.name}”.{' '}
      {explainRenderSource({
        source: { from: result.from, renderer: result.renderer, seed: result.seed, transitions: result.transitions },
        at: result.at,
      })}
      .
    </p>
    <div class="render-dialog__actions">
      <button type="button" class="button button--tonal" onClick={render.close}>
        Close
      </button>
    </div>
  </>
)

type SpentInput = { readonly offer: RenderOffer; readonly stage: RenderStage }

// What a failure may have cost: the upload is billed on its own.
const explainSpent = ({ offer, stage }: SpentInput): string => {
  if (offer.renderer === 'preview') return 'Nothing was sent, nothing was spent.'
  return stage === 'composing'
    ? 'The upload had gone through and is likely billed; the composition should not be.'
    : 'Nothing should have been billed.'
}

const focusOnce = (element: HTMLButtonElement | null): void => {
  element?.focus()
}
