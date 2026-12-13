import { describe, expect, it } from 'vitest'
import { stepKeyOf, type KeyPress } from './useSteps.ts'

const press = (changes: Partial<KeyPress>): KeyPress => ({
  key: 'z',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...changes,
})

describe('stepKeyOf', () => {
  it('undoes with Ctrl+Z or Cmd+Z', () => {
    expect(stepKeyOf(press({ ctrlKey: true }))).toBe('undo')
    expect(stepKeyOf(press({ metaKey: true }))).toBe('undo')
  })

  it('redoes with Shift held too, whatever case that gives the letter, or with Ctrl+Y', () => {
    expect(stepKeyOf(press({ key: 'Z', metaKey: true, shiftKey: true }))).toBe('redo')
    expect(stepKeyOf(press({ ctrlKey: true, shiftKey: true }))).toBe('redo')
    expect(stepKeyOf(press({ key: 'y', ctrlKey: true }))).toBe('redo')
  })

  it('leaves every other press alone', () => {
    const others = [press({}), press({ key: 'x', ctrlKey: true }), press({ ctrlKey: true, altKey: true }), press({ shiftKey: true })]
    expect(others.map(stepKeyOf)).toEqual(Array(4).fill(undefined))
  })
})
