import type { Digit, Exponent, Key, Operator } from '../domain/key'
import { admits, type Mode } from '../domain/mode'

export type Tone = 'accent' | 'muted' | 'plain'

/** How wide a mode's pad is. Closed, so the grid class for each one is exhaustive. */
export type Columns = 4 | 5

export type Pad = Readonly<{
  key: Key
  /** What the key shows, and what a reader hears — the label is the accessible name. */
  face: string
  label: string
  tone: Tone
}>

export const OPERATOR_FACES: Readonly<Record<Operator, string>> = {
  divide: '÷',
  multiply: '×',
  subtract: '−',
  add: '+',
  power: '^',
}

const operator = (operator: Operator): Pad => ({
  key: { press: 'operator', operator },
  face: OPERATOR_FACES[operator],
  label: operator,
  tone: 'accent',
})

const digit = (face: Digit): Pad => ({
  key: { press: 'digit', digit: face },
  face,
  label: face,
  tone: 'plain',
})

const raise = (exponent: Exponent, face: string, label: string): Pad => ({
  key: { press: 'raise', exponent },
  face,
  label,
  tone: 'muted',
})

/**
 * A row of the pad: the four keys every mode offers, and the one key extended adds in
 * front of them. Pairing them here is what keeps the extra column exactly one key deep
 * per row, so the grid stays rectangular without anything having to count.
 */
type Row = Readonly<{ extended: Pad; basic: readonly Pad[] }>

/** Five rows, laid out the way the keys sit on the calculator. */
const ROWS: readonly Row[] = [
  {
    extended: raise('2', 'x²', 'square'),
    basic: [
      { key: { press: 'backspace' }, face: '⌫', label: 'backspace', tone: 'muted' },
      { key: { press: 'clear' }, face: 'AC', label: 'clear', tone: 'muted' },
      { key: { press: 'percent' }, face: '%', label: 'percent', tone: 'muted' },
      operator('divide'),
    ],
  },
  {
    extended: raise('3', 'x³', 'cube'),
    basic: [digit('7'), digit('8'), digit('9'), operator('multiply')],
  },
  {
    extended: raise('1/2', '√', 'square root'),
    basic: [digit('4'), digit('5'), digit('6'), operator('subtract')],
  },
  {
    // The one extended key that takes a second operand, so it is toned as the operator
    // it is rather than as the one-key shorthands around it.
    extended: { key: { press: 'operator', operator: 'power' }, face: 'xʸ', label: 'power', tone: 'accent' },
    basic: [digit('1'), digit('2'), digit('3'), operator('add')],
  },
  {
    extended: raise('-1', '1/x', 'reciprocal'),
    basic: [
      { key: { press: 'negate' }, face: '±', label: 'negate', tone: 'plain' },
      digit('0'),
      { key: { press: 'point' }, face: '.', label: '.', tone: 'plain' },
      { key: { press: 'equals' }, face: '=', label: 'equals', tone: 'accent' },
    ],
  },
]

export type Keypad = Readonly<{ columns: Columns; pads: readonly Pad[] }>

/**
 * The pad a mode offers. Basic is the calculator as it has always been; extended puts
 * one more column in front of it, so every key a person already knows keeps its place
 * in the row (ADR 13). Which modes get that column is the domain's answer, not a second
 * list kept in step with it by hand.
 */
export const keypadFor = (mode: Mode): Keypad => {
  const extended = admits(mode, 'power')
  return {
    columns: extended ? 5 : 4,
    pads: ROWS.flatMap((row) => (extended ? [row.extended, ...row.basic] : row.basic)),
  }
}
