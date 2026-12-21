import { describe, expect, it } from 'vitest'
import { itemAfter, menuMoveOf } from './menuKeys.ts'

const labels = ['Export WAV', 'Duplicate', 'Rename', 'Remove'] as const

describe('menuMoveOf', () => {
  it('reads arrows, Home and End', () => {
    expect(menuMoveOf('ArrowDown')).toEqual({ type: 'next' })
    expect(menuMoveOf('ArrowUp')).toEqual({ type: 'previous' })
    expect(menuMoveOf('Home')).toEqual({ type: 'first' })
    expect(menuMoveOf('End')).toEqual({ type: 'last' })
  })

  it('reads a printable key as a letter, in lower case', () => {
    expect(menuMoveOf('R')).toEqual({ type: 'letter', letter: 'r' })
  })

  it('leaves every other key to the page', () => {
    expect(menuMoveOf('Tab')).toBeUndefined()
    expect(menuMoveOf('Enter')).toBeUndefined()
    expect(menuMoveOf(' ')).toBeUndefined()
  })
})

describe('itemAfter', () => {
  it('goes round at both ends', () => {
    expect(itemAfter({ move: { type: 'next' }, current: 3, labels })).toBe(0)
    expect(itemAfter({ move: { type: 'previous' }, current: 0, labels })).toBe(3)
  })

  it('starts from the first or the last item when none has the focus', () => {
    expect(itemAfter({ move: { type: 'next' }, current: undefined, labels })).toBe(0)
    expect(itemAfter({ move: { type: 'previous' }, current: undefined, labels })).toBe(3)
  })

  it('jumps to the ends', () => {
    expect(itemAfter({ move: { type: 'first' }, current: 2, labels })).toBe(0)
    expect(itemAfter({ move: { type: 'last' }, current: 0, labels })).toBe(3)
  })

  it('goes to the next item that starts with a letter, round the end', () => {
    expect(itemAfter({ move: { type: 'letter', letter: 'r' }, current: 0, labels })).toBe(2)
    expect(itemAfter({ move: { type: 'letter', letter: 'r' }, current: 2, labels })).toBe(3)
    expect(itemAfter({ move: { type: 'letter', letter: 'r' }, current: 3, labels })).toBe(2)
  })

  it('stays put on a letter no item starts with', () => {
    expect(itemAfter({ move: { type: 'letter', letter: 'z' }, current: 1, labels })).toBe(1)
  })

  it('has nowhere to go in an empty menu', () => {
    expect(itemAfter({ move: { type: 'next' }, current: undefined, labels: [] })).toBeUndefined()
  })
})
