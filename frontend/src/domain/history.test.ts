import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { afterKey, afterOutcome, empty, record, type Entry, type History } from './history'
import { applyOutcome, initial, reduce, type Session } from './session'
import { DIGITS, EXPONENTS, type Key, type Operator } from './key'
import type { Outcome } from './outcome'

const CALCULATION = { kind: 'binary', operator: 'add', left: '1', right: '2' } as const

const MARK: Entry = { entry: 'mark' }
const CALC: Entry = { entry: 'calculation', calculation: CALCULATION, result: '3' }

const leadsWithMark = (history: History): boolean => {
  const first = history[0]
  return first !== undefined && first.entry === 'mark'
}

const hasAdjacentMarks = (history: History): boolean =>
  history.some((entry, index) => {
    if (entry.entry !== 'mark') return false
    const previous = history[index - 1]
    return previous !== undefined && previous.entry === 'mark'
  })

const digits = fc.constantFrom(...DIGITS)
const operators = fc.constantFrom<Operator[]>('add', 'subtract', 'multiply', 'divide', 'power')

const keys: fc.Arbitrary<Key> = fc.oneof(
  digits.map((digit) => ({ press: 'digit', digit }) as const),
  operators.map((operator) => ({ press: 'operator', operator }) as const),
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

const outcomes: fc.Arbitrary<Outcome> = fc.oneof(
  { weight: 8, arbitrary: fc.constant<Outcome>({ ok: true, result: '3' }) },
  {
    weight: 1,
    arbitrary: fc.constant<Outcome>({
      ok: false,
      error: { code: 'DIVISION_BY_ZERO', message: 'division by zero' },
    }),
  },
)

const answers = fc.array(outcomes, { minLength: 1, maxLength: 20 })

type Run = { readonly session: Session; readonly history: History; readonly answered: number }

const START: Run = { session: initial, history: empty, answered: 0 }

/**
 * The keypad and the tape driven together, the way the component drives them: every
 * command is settled before the next key, and the history is folded beside the session
 * rather than inside it.
 */
const driven = (given: readonly Outcome[]) => {
  const answer = (nth: number): Outcome => {
    const outcome = given[nth % given.length]
    if (outcome === undefined) throw new Error('driven with no answer to give')
    return outcome
  }

  const press = (run: Run, key: Key): Run => {
    const step = reduce(run.session, key)
    const history = afterKey(run.history, run.session, step.session)
    if (step.command.run === 'none') return { ...run, session: step.session, history }
    if (step.session.status.status !== 'awaiting') throw new Error('a command without an await')
    const outcome = answer(run.answered)
    return {
      session: applyOutcome(step.session, outcome),
      history: afterOutcome(history, step.session.status.awaiting, outcome),
      answered: run.answered + 1,
    }
  }

  return { press, fold: (pressed: readonly Key[]): Run => pressed.reduce(press, START) }
}

describe('the history as a tape beside the session', () => {
  it('never leads with a mark', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(CALC, MARK), { maxLength: 20 }), (entries) => {
        const built = entries.reduce(record, empty)
        expect(leadsWithMark(built)).toBe(false)
      }),
    )
  })

  it('collapses consecutive marks', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(CALC, MARK), { maxLength: 20 }), (entries) => {
        const built = entries.reduce(record, empty)
        expect(hasAdjacentMarks(built)).toBe(false)
      }),
    )
  })

  it('always appends a calculation', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(CALC, MARK), { maxLength: 20 }), (entries) => {
        const built = entries.reduce(record, empty)
        expect(record(built, CALC).length).toBe(built.length + 1)
      }),
    )
  })

  // The load-bearing one: whatever is pressed, the tape only ever grows at its end. A
  // clear appends a mark; it never drops what came before it. Nothing else in this file
  // would catch a truncation that happened to leave the length right.
  it('only ever grows, and never rewrites what is already on it', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 60 }), answers, (pressed, given) => {
        const { press } = driven(given)
        let run = START
        for (const key of pressed) {
          const before = run.history
          run = press(run, key)
          expect(run.history.length).toBeGreaterThanOrEqual(before.length)
          expect(run.history.slice(0, before.length)).toEqual(before)
        }
      }),
    )
  })

  it('records every composed calculation and no implied one', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 60 }), answers, (pressed, given) => {
        const { press } = driven(given)
        let run = START
        let composed = 0
        for (const key of pressed) {
          const step = reduce(run.session, key)
          if (step.command.run === 'evaluate' && step.session.status.status === 'awaiting') {
            if (step.session.status.awaiting.then !== 'substitute') composed += 1
          }
          run = press(run, key)
        }
        const recorded = run.history.filter((entry) => entry.entry !== 'mark')
        expect(recorded.length).toBe(composed)
      }),
    )
  })

  it('records a failure as a failure, beside the calculation that caused it', () => {
    const { fold } = driven([
      { ok: false, error: { code: 'DIVISION_BY_ZERO', message: 'division by zero' } },
    ])
    const divided = fold([
      { press: 'digit', digit: '1' },
      { press: 'operator', operator: 'divide' },
      { press: 'digit', digit: '0' },
      { press: 'equals' },
    ])
    expect(divided.history).toEqual([
      {
        entry: 'failure',
        calculation: { kind: 'binary', operator: 'divide', left: '1', right: '0' },
        error: { code: 'DIVISION_BY_ZERO', message: 'division by zero' },
      },
    ])
  })

  // Both replace what is showing and leave a pending operation alone, so the tape is
  // the only place they part: the root is the calculation the user asked for, where the
  // hundredth is one the calculator took on their behalf while they built something else.
  it('records a one-key power but not the percent behind a percentage', () => {
    const { fold } = driven([{ ok: true, result: '3' }])
    const rooted = fold([{ press: 'digit', digit: '9' }, { press: 'raise', exponent: '1/2' }])
    expect(rooted.history).toEqual([
      {
        entry: 'calculation',
        calculation: { kind: 'binary', operator: 'power', left: '9', right: '1/2' },
        result: '3',
      },
    ])

    const percented = fold([{ press: 'digit', digit: '9' }, { press: 'percent' }])
    expect(percented.history).toEqual(empty)
  })

  it('leaves a pending operation standing while a one-key power resolves', () => {
    const { fold } = driven([{ ok: true, result: '3' }])
    const rooted = fold([
      { press: 'digit', digit: '5' },
      { press: 'operator', operator: 'add' },
      { press: 'digit', digit: '9' },
      { press: 'raise', exponent: '1/2' },
    ])
    expect(rooted.session.pending.some).toBe(true)
    expect(rooted.history.map((entry) => entry.entry)).toEqual(['calculation'])
  })

  it('marks a clear that threw something away, and only then', () => {
    const { fold } = driven([{ ok: true, result: '3' }])
    const nothing = fold([{ press: 'clear' }])
    expect(nothing.history).toEqual(empty)

    const something = fold([
      { press: 'digit', digit: '1' },
      { press: 'operator', operator: 'add' },
      { press: 'digit', digit: '2' },
      { press: 'equals' },
      { press: 'clear' },
    ])
    expect(something.history.map((entry) => entry.entry)).toEqual(['calculation', 'mark'])
  })

  it('marks a delete that unwinds an operator, but not one inside a literal', () => {
    const { fold } = driven([{ ok: true, result: '3' }])
    const inLiteral = fold([
      { press: 'digit', digit: '1' },
      { press: 'operator', operator: 'add' },
      { press: 'digit', digit: '2' },
      { press: 'equals' },
      { press: 'digit', digit: '4' },
      { press: 'digit', digit: '5' },
      { press: 'backspace' },
    ])
    expect(inLiteral.history.map((entry) => entry.entry)).toEqual(['calculation'])

    const unwound = fold([
      { press: 'digit', digit: '1' },
      { press: 'operator', operator: 'add' },
      { press: 'digit', digit: '2' },
      { press: 'equals' },
      { press: 'operator', operator: 'add' },
      { press: 'digit', digit: '4' },
      { press: 'backspace' },
      { press: 'backspace' },
    ])
    expect(unwound.history.map((entry) => entry.entry)).toEqual(['calculation', 'mark'])
  })

  // Since `Pending` carries `restore`, unwinding an operator hands the literal back still
  // being typed — so deleting a whole expression away throws structure away twice: once
  // at the operator, once on reaching the beginning. Nothing is recorded between them, so
  // the tape must still show a single line. This is the collapse law doing real work.
  it('draws one line for a whole expression deleted away, not two', () => {
    const { fold } = driven([{ ok: true, result: '3' }])
    const deleted = fold([
      { press: 'digit', digit: '1' },
      { press: 'operator', operator: 'add' },
      { press: 'digit', digit: '2' },
      { press: 'equals' },
      { press: 'digit', digit: '1' },
      { press: 'digit', digit: '2' },
      { press: 'operator', operator: 'add' },
      { press: 'digit', digit: '3' },
      ...Array.from({ length: 7 }, (): Key => ({ press: 'backspace' })),
    ])
    expect(deleted.session).toEqual(initial)
    expect(deleted.history.map((entry) => entry.entry)).toEqual(['calculation', 'mark'])
  })
})
