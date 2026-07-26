import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { admits, admitsKey, expressible, MODES, type Mode } from './mode'
import { applyOutcome, initial as blank, reduce, type Session } from './session'
import { DIGITS, EXPONENTS, type Key, type Operator } from './key'
import type { Outcome } from './outcome'

const OPERATORS: readonly Operator[] = ['add', 'subtract', 'multiply', 'divide', 'power']

const modes = fc.constantFrom<Mode[]>(...MODES)

/** A pair of modes in widening order — the direction that must never cost anything. */
const widenings = fc
  .tuple(modes, modes)
  .filter(([narrow, wide]) => MODES.indexOf(narrow) <= MODES.indexOf(wide))

const keys: fc.Arbitrary<Key> = fc.oneof(
  fc.constantFrom(...DIGITS).map((digit) => ({ press: 'digit', digit }) as const),
  fc.constantFrom(...OPERATORS).map((operator) => ({ press: 'operator', operator }) as const),
  fc.constantFrom(...EXPONENTS).map((exponent) => ({ press: 'raise', exponent }) as const),
  fc.constantFrom<Key[]>(
    { press: 'point' },
    { press: 'equals' },
    { press: 'percent' },
    { press: 'negate' },
    { press: 'backspace' },
    { press: 'clear' },
  ),
)

/** One answer for every calculation, so a fold reaches the states that follow one. */
const ANSWER: Outcome = { ok: true, result: '6' }

type Run = { readonly session: Session; readonly sent: readonly Operator[] }

/**
 * Folds keys and collects the operators that reached the wire. `settling` decides
 * whether each answer lands: left unsettled, the run stops on a calculation in flight,
 * which is one of the three places `expressible` has to look.
 */
const foldFrom = (session: Session, pressed: readonly Key[], settling: boolean): Run =>
  pressed.reduce<Run>(
    (run, key) => {
      const step = reduce(run.session, key)
      if (step.command.run === 'none') return { ...run, session: step.session }
      return {
        session: settling ? applyOutcome(step.session, ANSWER) : step.session,
        sent: [...run.sent, step.command.calculation.operator],
      }
    },
    { session, sent: [] },
  )

const fold = (pressed: readonly Key[], settling: boolean): Run => foldFrom(blank, pressed, settling)

const inMode = (mode: Mode) => (pressed: readonly Key[]) => pressed.filter((key) => admitsKey(mode, key))

describe('the modes nest', () => {
  it('never takes an operator away from a narrower mode', () => {
    fc.assert(
      fc.property(widenings, fc.constantFrom(...OPERATORS), ([narrow, wide], operator) => {
        if (admits(narrow, operator)) expect(admits(wide, operator)).toBe(true)
      }),
    )
  })

  it('never takes a key away from a narrower mode', () => {
    fc.assert(
      fc.property(widenings, keys, ([narrow, wide], key) => {
        if (admitsKey(narrow, key)) expect(admitsKey(wide, key)).toBe(true)
      }),
    )
  })

  it('keeps power out of the basic calculator', () => {
    expect(admits('basic', 'power')).toBe(false)
    expect(admitsKey('basic', { press: 'operator', operator: 'power' })).toBe(false)
    expect(admitsKey('basic', { press: 'raise', exponent: '1/2' })).toBe(false)
    expect(admitsKey('extended', { press: 'raise', exponent: '1/2' })).toBe(true)
  })

  it('offers every basic key in every mode', () => {
    fc.assert(
      fc.property(modes, keys, (mode, key) => {
        if (admitsKey('basic', key)) expect(admitsKey(mode, key)).toBe(true)
      }),
    )
  })
})

describe('changing mode', () => {
  it('never has to clear when the alphabet widens', () => {
    fc.assert(
      fc.property(widenings, fc.array(keys, { maxLength: 24 }), fc.boolean(), ([narrow, wide], pressed, settling) => {
        const { session } = fold(inMode(narrow)(pressed), settling)
        expect(expressible(wide, session)).toBe(true)
      }),
    )
  })

  it('is legal in every mode once the session is cleared', () => {
    fc.assert(
      fc.property(modes, fc.array(keys, { maxLength: 24 }), fc.boolean(), (mode, pressed, settling) => {
        const { session } = fold([...pressed, { press: 'clear' }], settling)
        expect(session).toEqual(blank)
        expect(expressible(mode, session)).toBe(true)
      }),
    )
  })

  /**
   * The claim `expressible` exists to make, stated as behaviour rather than by
   * re-deriving what it reads. Work is built with the whole alphabet and the lever pulled
   * down part-way through; whenever it went through without asking, everything that
   * follows has to stay inside the narrower mode — including the answer to a calculation
   * that was still in flight when the lever moved, which is where a confirmation carries
   * an operator that has not become pending yet.
   */
  it('never lets a mode it switched to silently send an operator that mode refuses', () => {
    fc.assert(
      fc.property(
        fc.array(keys, { maxLength: 24 }),
        fc.array(keys, { maxLength: 12 }),
        fc.boolean(),
        (before, after, settling) => {
          const opened = fold(before, settling)
          if (!expressible('basic', opened.session)) return
          const landed =
            opened.session.status.status === 'awaiting'
              ? applyOutcome(opened.session, ANSWER)
              : opened.session
          const narrowed = foldFrom(landed, inMode('basic')(after), true)
          expect(narrowed.sent.every((operator) => admits('basic', operator))).toBe(true)
          expect(expressible('basic', narrowed.session)).toBe(true)
        },
      ),
    )
  })
})

/**
 * The safety claim the whole design rests on: keys a mode offers can only ever put
 * operators that mode admits on the wire. Without it a keypad could send a calculation
 * its own mode would refuse, and the lever would be decoration.
 */
describe('a mode', () => {
  it('only ever sends calculations it admits', () => {
    fc.assert(
      fc.property(modes, fc.array(keys, { maxLength: 24 }), fc.boolean(), (mode, pressed, settling) => {
        const { sent } = fold(inMode(mode)(pressed), settling)
        expect(sent.every((operator) => admits(mode, operator))).toBe(true)
      }),
    )
  })
})
