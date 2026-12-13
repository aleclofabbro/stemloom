import { allKeys, declaredKey, keyName, unknownKey, type KeyState } from '../../domain/key.ts'
import { keyOfName } from '../format.ts'

type KeyPickerProps = {
  readonly value: KeyState
  readonly onChange: (key: KeyState) => void
  readonly label: string
  /** What "no key" reads as: "Key?" on a fragment, "Any key" in a filter. */
  readonly noneText: string
}

export const KeyPicker = ({ value, onChange, label, noneText }: KeyPickerProps) => (
  <select
    class={`input input--small numeric${value.type === 'unknown' ? ' is-unknown' : ''}`}
    aria-label={label}
    value={value.type === 'declared' ? keyName(value.key) : ''}
    onChange={(event) => {
      const key = keyOfName({ name: event.currentTarget.value, keys: allKeys })
      onChange(key === undefined ? unknownKey : declaredKey(key))
    }}
  >
    <option value="">{noneText}</option>
    {allKeys.map((key) => (
      <option key={keyName(key)} value={keyName(key)}>
        {keyName(key)}
      </option>
    ))}
  </select>
)
