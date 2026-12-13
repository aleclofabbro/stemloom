import { keyName, unknownKey } from '../../domain/key.ts'
import { libraryFilterOf, type FilterForm } from './filterForm.ts'
import { KeyPicker } from './KeyPicker.tsx'

type LibraryFiltersProps = {
  readonly form: FilterForm
  readonly genres: readonly string[]
  readonly instruments: readonly string[]
  readonly onChange: (form: FilterForm) => void
}

export const LibraryFilters = ({ form, genres, instruments, onChange }: LibraryFiltersProps) => {
  const key = libraryFilterOf(form).key
  return (
    <div class="filters">
      <input
        class="input filters__search"
        type="search"
        placeholder="Search name, origin, key, instrument, genre"
        aria-label="Search the library"
        value={form.text}
        onInput={(event) => {
          onChange({ ...form, text: event.currentTarget.value })
        }}
      />
      <div class="filters__row filters__row--tags">
        <select
          class="input input--small"
          aria-label="Genre"
          value={form.genre}
          onChange={(event) => {
            onChange({ ...form, genre: event.currentTarget.value })
          }}
        >
          <option value="">Any genre</option>
          {genres.map((genre) => (
            <option key={genre} value={genre}>
              {genre}
            </option>
          ))}
        </select>
        <select
          class="input input--small"
          aria-label="Instrument"
          value={form.instrument}
          onChange={(event) => {
            onChange({ ...form, instrument: event.currentTarget.value })
          }}
        >
          <option value="">Any instrument</option>
          {instruments.map((instrument) => (
            <option key={instrument} value={instrument}>
              {instrument}
            </option>
          ))}
        </select>
      </div>
      <div class="filters__row">
        <span class="filters__bpm">
          <input
            class="input input--small input--bpm numeric"
            type="number"
            min="0"
            placeholder="min"
            aria-label="Lowest BPM"
            value={form.bpmMin}
            onInput={(event) => {
              onChange({ ...form, bpmMin: event.currentTarget.value })
            }}
          />
          <span class="filters__dash">–</span>
          <input
            class="input input--small input--bpm numeric"
            type="number"
            min="0"
            placeholder="max"
            aria-label="Highest BPM"
            value={form.bpmMax}
            onInput={(event) => {
              onChange({ ...form, bpmMax: event.currentTarget.value })
            }}
          />
          <span class="filters__unit">BPM</span>
        </span>
        <KeyPicker
          value={key === undefined ? unknownKey : { type: 'declared', key }}
          label="Key, or its relative"
          noneText="Any key"
          size="small"
          onChange={(picked) => {
            onChange({ ...form, key: picked.type === 'declared' ? keyName(picked.key) : '' })
          }}
        />
      </div>
    </div>
  )
}
