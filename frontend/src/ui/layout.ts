import type { Key, Operator } from '../domain/key'

export type Tone = 'accent' | 'muted' | 'plain'

export type Pad = Readonly<{
  key: Key
  /** What the key shows, and what a reader hears — the label is the accessible name. */
  face: string
  label: string
  tone: Tone
  wide?: true
}>

export const OPERATOR_FACES: Readonly<Record<Operator, string>> = {
  divide: '÷',
  multiply: '×',
  subtract: '−',
  add: '+',
}

const operator = (operator: Operator): Pad => ({
  key: { press: 'operator', operator },
  face: OPERATOR_FACES[operator],
  label: operator,
  tone: 'accent',
})

const digit = (face: '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'): Pad => ({
  key: { press: 'digit', digit: face },
  face,
  label: face,
  tone: 'plain',
})

/** Five rows of four, laid out the way the keys sit on the calculator. */
export const KEYPAD: readonly (readonly Pad[])[] = [
  [
    { key: { press: 'backspace' }, face: '⌫', label: 'backspace', tone: 'muted' },
    { key: { press: 'clear' }, face: 'AC', label: 'clear', tone: 'muted' },
    { key: { press: 'percent' }, face: '%', label: 'percent', tone: 'muted' },
    operator('divide'),
  ],
  [digit('7'), digit('8'), digit('9'), operator('multiply')],
  [digit('4'), digit('5'), digit('6'), operator('subtract')],
  [digit('1'), digit('2'), digit('3'), operator('add')],
  [
    { key: { press: 'negate' }, face: '±', label: 'negate', tone: 'plain' },
    digit('0'),
    { key: { press: 'point' }, face: '.', label: '.', tone: 'plain' },
    { key: { press: 'equals' }, face: '=', label: 'equals', tone: 'accent' },
  ],
]
