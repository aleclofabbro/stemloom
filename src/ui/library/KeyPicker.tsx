import { allKeys, declaredKey, keyName, unknownKey, type KeyState } from '../../domain/key.ts'
import { keyOfName } from '../format.ts'

type KeyPickerProps = {
  readonly value: KeyState
  readonly onChange: (key: KeyState) => void
  readonly label: string
  /** What "no key" reads as: "Key?" on a fragment, "Any key" in a filter. */
  readonly noneText: string
  /** A form field, a small filter, or a value set in a line of text. */
  readonly size: 'field' | 'small' | 'inline'
  /** Whether "no key" is drawn as something missing; not for drums, which have none to lack. */
  readonly flagsNone?: boolean | undefined
  /** What it says when pointed at: where the key comes from, on a fragment. */
  readonly title?: string | undefined
}

export const KeyPicker = ({ value, onChange, label, noneText, size, flagsNone = true, title }: KeyPickerProps) => (
  <select
    class={`input${sizeClasses[size]} numeric${value.type === 'unknown' && flagsNone ? ' is-unknown' : ''}`}
    aria-label={label}
    title={title}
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

const sizeClasses: Readonly<Record<KeyPickerProps['size'], string>> = {
  field: '',
  small: ' input--small',
  inline: ' input--inline',
}
