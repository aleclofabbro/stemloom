// Where a song starts: what the grid is, in a sentence and a sketch, and one
// press that fills it. With an empty library that press brings in the demo
// loops and composes a first song from them; with loops already there, it
// composes from those.

import { Fragment } from 'preact'
import { demoLoops } from '../../domain/demoPack.ts'
import type { Composer } from '../compose/useComposer.ts'

type GridStartProps = {
  readonly composer: Composer
  readonly libraryIsEmpty: boolean
  /** True while the library lacks loops of the demo pack. */
  readonly canAddDemoLoops: boolean
}

export const GridStart = ({ composer, libraryIsEmpty, canAddDemoLoops }: GridStartProps) => {
  const busy = composer.state.type === 'applying'
  return (
    <div class="start">
      <div class="start__text">
        <p class="start__eyebrow">Tracks × sections</p>
        <h2 class="start__title">A song is a grid of loops.</h2>
        <p class="start__lead">
          Rows are tracks, columns are sections. Each section has its own bars, tempo and key, and every loop in it is
          stretched and transposed to fit. A cell can hold a whole grid of its own.
        </p>
        <div class="start__actions">
          <button
            type="button"
            class="button button--primary button--large"
            disabled={busy}
            onClick={libraryIsEmpty ? composer.startFromDemo : composer.compose}
          >
            {busy ? <span class="spinner" aria-hidden="true" /> : null}
            {libraryIsEmpty ? 'Compose a starting point' : 'Compose from your library'}
          </button>
          {!libraryIsEmpty && canAddDemoLoops ? (
            <button type="button" class="button button--tonal button--large" disabled={busy} onClick={composer.addDemoLoops}>
              Add the demo loops
            </button>
          ) : null}
          <button type="button" class="button button--large" disabled={busy} onClick={composer.startBlank}>
            Start with an empty grid
          </button>
        </div>
        <p class="start__note hint">
          {libraryIsEmpty
            ? `Adds ${String(demoLoops.length)} demo loops, synthesised here in your browser, and lays out a random song from them: no API key, no network, nobody else's audio. Reshuffle it, then make it yours.`
            : 'A random song from the loops in your library: reshuffle it until it is worth correcting by hand.'}
        </p>
      </div>
      <StartSketch />
    </div>
  )
}

// --- the sketch -----------------------------------------------------------------------------------

type SketchCell = 'loop' | 'nested' | 'empty'

const sketchSections = ['Intro', 'Verse', 'Chorus', 'Outro']

const sketchTracks: readonly { readonly name: string; readonly cells: readonly SketchCell[] }[] = [
  { name: 'Drums', cells: ['empty', 'loop', 'loop', 'loop'] },
  { name: 'Bass', cells: ['empty', 'loop', 'loop', 'empty'] },
  { name: 'Keys', cells: ['loop', 'loop', 'nested', 'loop'] },
  { name: 'Lead', cells: ['loop', 'empty', 'loop', 'empty'] },
]

/** A grid in small, as the app draws one: decoration, so hidden from assistive technology. */
const StartSketch = () => (
  <div class="sketch" aria-hidden="true">
    <span />
    {sketchSections.map((name) => (
      <span key={name} class="sketch__section">
        {name}
      </span>
    ))}
    {sketchTracks.map(({ name, cells }, trackIndex) => (
      <Fragment key={name}>
        <span class={`sketch__track thread-${String(trackIndex + 1)}`}>
          {name}
        </span>
        {cells.map((cell, sectionIndex) => (
          <span key={sectionIndex} class={`sketch__cell sketch__cell--${cell} thread-${String(trackIndex + 1)}`}>
            {cell === 'loop' ? <SketchWave seed={trackIndex * 4 + sectionIndex} /> : null}
            {cell === 'nested' ? <SketchNested /> : null}
          </span>
        ))}
      </Fragment>
    ))}
  </div>
)

const waveBars = 18

/** A waveform in small: bars whose heights rise and fall, differently for each seed. */
const SketchWave = ({ seed }: { readonly seed: number }) => (
  <svg class="sketch__wave" viewBox={`0 0 ${String(waveBars * 4)} 20`} preserveAspectRatio="none">
    {Array.from({ length: waveBars }, (_, bar) => {
      const height = 4 + 14 * Math.abs(Math.sin(bar * (0.9 + seed * 0.17) + seed))
      return <rect key={bar} x={bar * 4} y={10 - height / 2} width="2.4" height={height} rx="1" />
    })}
  </svg>
)

const SketchNested = () => (
  <span class="sketch__nested">
    <span class="thread-1" />
    <span class="thread-2" />
    <span />
    <span class="thread-2" />
  </span>
)
