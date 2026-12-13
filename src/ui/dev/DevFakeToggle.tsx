// Development only (rendered behind import.meta.env.DEV): switch to the fake
// generator, and make it fail like the real API to see the error states.

import { fakeFailures, type FakeFailure, type FakeSetting } from './devFake.ts'

type DevFakeToggleProps = { readonly setting: FakeSetting; readonly onChange: (setting: FakeSetting) => void }

export const DevFakeToggle = ({ setting, onChange }: DevFakeToggleProps) => (
  <div class="dev-toggle" title="Development only: not in the production build">
    <span class="dev-toggle__tag">dev</span>
    <label class="check">
      <input
        type="checkbox"
        checked={setting.type === 'on'}
        onChange={(event) => {
          onChange(event.currentTarget.checked ? { type: 'on', failure: 'none' } : { type: 'off' })
        }}
      />
      Fake generator
    </label>
    {setting.type === 'on' ? (
      <select
        class="input input--small"
        aria-label="Fake outcome"
        value={setting.failure}
        onChange={(event) => {
          onChange({ type: 'on', failure: event.currentTarget.value as FakeFailure })
        }}
      >
        {(Object.keys(fakeFailures) as FakeFailure[]).map((name) => (
          <option key={name} value={name}>
            {name === 'none' ? 'succeeds' : `fails: ${name}`}
          </option>
        ))}
      </select>
    ) : null}
  </div>
)
