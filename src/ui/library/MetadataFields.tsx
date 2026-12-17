// The fields of a fragment's line of metadata beside tempo, key and genre:
// instrument, bars and meter. Each says where its value comes from when
// pointed at, and marks an estimate with "~". A value typed or picked is
// declared by the user.

import { commonTime, meterName, sameMeter, usualMeters, type Meter } from '../../domain/bars.ts'
import { fragmentBarLimits, typedBars } from '../../domain/fragment.ts'
import { typedInstrument } from '../../domain/instrument.ts'
import { declaredIfAny, valueOf, type Known } from '../../domain/known.ts'
import { provenanceOf } from './provenance.ts'

/** The id of the datalist that suggests instruments; the library renders it once. */
export const instrumentSuggestionsId = 'instrument-suggestions'

type FieldProps<T> = {
  readonly value: Known<T>
  /** "Instrument of Lazy drums": every row has one, so each says whose it is. */
  readonly label: string
  readonly onChange: (value: Known<T>) => void
}

export const InstrumentControl = ({ value, label, onChange }: FieldProps<string>) => {
  const shown = valueOf(value) ?? ''
  return (
    <span class="field-inline">
      <EstimateMark known={value} />
      <input
        class={`input input--inline input--instrument${value.type === 'unknown' ? ' is-unknown' : ''}`}
        type="text"
        list={instrumentSuggestionsId}
        aria-label={label}
        placeholder="Instrument?"
        title={`Instrument: ${provenanceOf(value)} Drums and percussion are never transposed.`}
        value={shown}
        onChange={(event) => {
          const typed = typedInstrument(event.currentTarget.value)
          // The field shows the fragment: it changes when the description is recorded.
          event.currentTarget.value = shown
          if (valueOf(typed) !== valueOf(value)) onChange(typed)
        }}
      />
    </span>
  )
}

export const InstrumentSuggestions = ({ instruments }: { readonly instruments: readonly string[] }) => (
  <datalist id={instrumentSuggestionsId}>
    {instruments.map((instrument) => (
      <option key={instrument} value={instrument} />
    ))}
  </datalist>
)

type BarsControlProps = FieldProps<number> & {
  /** The bars shown when none are known: read from the length at the tempo, if there is one. */
  readonly fromLength: number | undefined
}

/** The bars it lasts: declared, estimated, or read from its length at its tempo, which is an estimate too. */
export const BarsControl = ({ value, fromLength, label, onChange }: BarsControlProps) => {
  const bars = valueOf(value) ?? fromLength
  const shown = bars === undefined ? '' : String(bars)
  const readFromLength = value.type === 'unknown' && fromLength !== undefined
  return (
    <span class="field-inline">
      {readFromLength ? <span class="estimate-mark">~</span> : <EstimateMark known={value} />}
      <input
        class={`input input--inline input--number numeric${bars === undefined ? ' is-unknown' : ''}`}
        type="number"
        min={fragmentBarLimits.min}
        max={fragmentBarLimits.max}
        step="1"
        aria-label={label}
        placeholder="?"
        title={`Bars: ${readFromLength ? 'Read from its length at its tempo.' : provenanceOf(value)} Type them to declare them.`}
        value={shown}
        onChange={(event) => {
          const typed = typedBars(event.currentTarget.value)
          event.currentTarget.value = shown
          if (typed.type === 'ok' && valueOf(typed.value) !== valueOf(value)) onChange(typed.value)
        }}
      />
      <span class="field-inline__unit">{bars === 1 ? 'bar' : 'bars'}</span>
    </span>
  )
}

/** The meter: one of the usual ones, or the one it has. Unknown is read as 4/4, and says so. */
export const MeterPicker = ({ value, label, onChange }: FieldProps<Meter>) => {
  const meter = valueOf(value)
  const offered = meter === undefined || usualMeters.some((each) => sameMeter({ a: each, b: meter })) ? usualMeters : [...usualMeters, meter]
  return (
    <span class="field-inline">
      <EstimateMark known={value} />
      <select
        class={`input input--inline numeric${meter === undefined ? ' is-unknown' : ''}`}
        aria-label={label}
        title={`Meter: ${meter === undefined ? `Unknown, read as ${meterName(commonTime)}.` : provenanceOf(value)}`}
        value={meter === undefined ? '' : meterName(meter)}
        onChange={(event) => {
          const picked = offered.find((each) => meterName(each) === event.currentTarget.value)
          onChange(declaredIfAny({ value: picked, by: 'user' }))
        }}
      >
        <option value="">{meterName(commonTime)}?</option>
        {offered.map((each) => (
          <option key={meterName(each)} value={meterName(each)}>
            {meterName(each)}
          </option>
        ))}
      </select>
    </span>
  )
}

/** "~" before a value that is only estimated; nothing before one declared or unknown. */
export const EstimateMark = ({ known }: { readonly known: Known<unknown> }) =>
  known.type === 'estimated' ? <span class="estimate-mark">~</span> : null
