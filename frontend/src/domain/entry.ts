import { none, some, type Option } from './option'
import type { Digit } from './key'

/**
 * A decimal literal under construction — what the keypad edits before any operation
 * is committed. The parts are held apart rather than as one string so that every
 * edit is total and the value stays spellable as a contract operand throughout:
 * `whole` is always at least one digit, and `fraction` is present exactly when a
 * point has been pressed.
 */
export type Entry = Readonly<{
  negative: boolean
  whole: string
  fraction: Option<string>
}>

/** What a physical calculator shows before it runs out of window. */
const MAX_DIGITS = 15

export const blank: Entry = { negative: false, whole: '0', fraction: none }

/** Nothing has been typed — a further delete has to step out of the literal entirely. */
export const isBlank = (entry: Entry): boolean =>
  !entry.negative && entry.whole === '0' && !entry.fraction.some

export const digit = (entry: Entry, pressed: Digit): Entry => {
  if (digitsOf(entry) >= MAX_DIGITS) return entry
  if (entry.fraction.some) return { ...entry, fraction: some(entry.fraction.value + pressed) }
  return { ...entry, whole: entry.whole === '0' ? pressed : entry.whole + pressed }
}

/** A second point is swallowed: a literal has at most one. */
export const point = (entry: Entry): Entry =>
  entry.fraction.some ? entry : { ...entry, fraction: some('') }

export const negate = (entry: Entry): Entry => ({ ...entry, negative: !entry.negative })

/**
 * Deleting past the last character resets the whole literal to zero — sign included,
 * since a lone minus is not a number anyone meant to type.
 */
export const backspace = (entry: Entry): Entry => {
  if (entry.fraction.some) {
    const digits = entry.fraction.value
    return digits === ''
      ? { ...entry, fraction: none }
      : { ...entry, fraction: some(digits.slice(0, -1)) }
  }
  const whole = entry.whole.slice(0, -1)
  return whole === '' ? blank : { ...entry, whole }
}

/** What the display shows, trailing point and all, because that is what was typed. */
export const text = (entry: Entry): string =>
  `${entry.negative ? '-' : ''}${entry.whole}${entry.fraction.some ? `.${entry.fraction.value}` : ''}`

/**
 * What goes on the wire. A point with no digits after it is dropped, which is the
 * only difference from `text` and the reason this is a contract operand by
 * construction rather than by validation.
 */
export const operand = (entry: Entry): string => {
  const fraction = entry.fraction.some && entry.fraction.value !== '' ? `.${entry.fraction.value}` : ''
  return `${entry.negative ? '-' : ''}${entry.whole}${fraction}`
}

const digitsOf = (entry: Entry): number =>
  entry.whole.length + (entry.fraction.some ? entry.fraction.value.length : 0)
