import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { applyOutcome, current, initial, reduce, type Session } from './session'
import { some } from './option'
import { parseRational, toExact } from './rational'
import { DIGITS, isDigit, type Key, type Operator } from './key'
import type { Outcome } from './outcome'
import type { components } from '../api/schema'
import { enumOf, patternOf } from '../../test/contract'
import { arithmetic, evaluateExactly } from '../../test/backend'

type Calculation = components['schemas']['BinaryOperation']

type Run = { readonly session: Session; readonly sent: readonly Calculation[] }

const start: Run = { session: initial, sent: [] }

const press = (run: Run, key: Key): Run => {
  const step = reduce(run.session, key)
  if (step.command.run === 'none') return { session: step.session, sent: run.sent }
  return {
    session: applyOutcome(step.session, evaluateExactly(step.command.calculation)),
    sent: [...run.sent, step.command.calculation],
  }
}

const fold = (keys: readonly Key[]): Run => keys.reduce(press, start)

const digits = fc.constantFrom(...DIGITS)
const operators = fc.constantFrom<Operator[]>('add', 'subtract', 'multiply', 'divide')

const keys: fc.Arbitrary<Key> = fc.oneof(
  digits.map((digit) => ({ press: 'digit', digit }) as const),
  operators.map((operator) => ({ press: 'operator', operator }) as const),
  fc.constantFrom<Key[]>(
    { press: 'point' },
    { press: 'equals' },
    { press: 'percent' },
    { press: 'negate' },
    { press: 'backspace' },
    { press: 'clear' },
  ),
)

const typed = (text: string): readonly Key[] =>
  Array.from(text).map((character) => {
    if (!isDigit(character)) throw new Error(`not a digit to type: ${character}`)
    return { press: 'digit', digit: character }
  })

describe('the session as a fold over keypresses', () => {
  it('only ever sends the contract a calculation it admits', () => {
    const operands = patternOf('OperandString')
    const known = enumOf('Operator')
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 60 }), (pressed) => {
        const run = fold(pressed)
        for (const calculation of run.sent) {
          expect(calculation.kind).toBe('binary')
          expect(known).toContain(calculation.operator)
          expect(calculation.left).toMatch(operands)
          expect(calculation.right).toMatch(operands)
        }
        expect(current(run.session)).toMatch(operands)
      }),
    )
  })

  it('takes no more than one operator between numbers', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 40 }), operators, operators, (pressed, first, second) => {
        const before = fold(pressed)
        const once = press(before, { press: 'operator', operator: first })
        const twice = press(once, { press: 'operator', operator: second })
        expect(twice.sent.length - before.sent.length).toBeLessThanOrEqual(1)
      }),
    )
  })

  it('is cleared to its beginning by AC, whatever came before', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 60 }), (pressed) => {
        expect(fold([...pressed, { press: 'clear' }]).session).toEqual(initial)
      }),
    )
  })

  // Any operator leads, over whatever the display is showing — the starting zero, or
  // the −0 a sign flip makes of it. A leading minus needs no special case: it is the
  // ordinary meaning of 0 − n that makes the first number negative.
  it('takes any operator first, over the leading zero it is showing', () => {
    fc.assert(
      fc.property(operators, (operator) => {
        expect(fold([{ press: 'operator', operator }]).session.pending).toEqual(
          some({ left: '0', operator }),
        )
        expect(fold([{ press: 'negate' }, { press: 'operator', operator }]).session.pending).toEqual(
          some({ left: '-0', operator }),
        )
      }),
    )

    expect(current(fold([{ press: 'operator', operator: 'subtract' }, ...typed('5'), { press: 'equals' }]).session))
      .toBe('-5')
  })

  it('chains left to right, exactly, confirming on each new operator', () => {
    const steps = fc.array(fc.tuple(operators, fc.integer({ min: 0, max: 999 })), {
      minLength: 1,
      maxLength: 5,
    })
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999 }), steps, (head, rest) => {
        const pressed: Key[] = [...typed(`${head}`)]
        for (const [operator, operand] of rest) {
          pressed.push({ press: 'operator', operator }, ...typed(`${operand}`))
        }
        pressed.push({ press: 'equals' })

        let expected = parseRational(`${head}`)
        for (const [operator, operand] of rest) {
          const right = parseRational(`${operand}`)
          if (!expected.some || !right.some) throw new Error('unspellable operand')
          const next = arithmetic(operator, expected.value, right.value)
          if (!next.some) return // division by zero: the chain stops, and other properties cover it
          expected = { some: true, value: next.value }
        }
        if (!expected.some) throw new Error('unspellable expectation')

        expect(current(fold(pressed).session)).toBe(toExact(expected.value))
      }),
    )
  })

  it('reads a percent as a hundredth of what is showing', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 999 }), fc.integer({ min: 1, max: 999 }), (left, right) => {
        const run = fold([
          ...typed(`${left}`),
          { press: 'operator', operator: 'multiply' },
          ...typed(`${right}`),
          { press: 'percent' },
          { press: 'equals' },
        ])
        const expected = parseRational(`${left * right}/100`)
        if (!expected.some) throw new Error('unspellable expectation')
        expect(current(run.session)).toBe(toExact(expected.value))
      }),
    )
  })

  // A percent and a sign flip both answer with a value that stands as the pending
  // operation's right operand. The next operator has to confirm with it, not replace
  // the operator and drop it.
  it('carries a computed operand into the pending operation', () => {
    const chain = (left: number, right: number, last: number, middle: Key): string => {
      const run = fold([
        ...typed(`${left}`),
        { press: 'operator', operator: 'add' },
        ...typed(`${right}`),
        middle,
        { press: 'operator', operator: 'multiply' },
        ...typed(`${last}`),
        { press: 'equals' },
      ])
      return current(run.session)
    }

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 99 }),
        fc.integer({ min: 1, max: 99 }),
        fc.integer({ min: 1, max: 99 }),
        (left, right, last) => {
          const percent = parseRational(`${(left * 100 + right) * last}/100`)
          if (!percent.some) throw new Error('unspellable expectation')
          expect(chain(left, right, last, { press: 'percent' })).toBe(toExact(percent.value))

          // The sign flip lands on the typed literal, so it negates the right operand.
          const negated = parseRational(`${(left - right) * last}`)
          if (!negated.some) throw new Error('unspellable expectation')
          expect(chain(left, right, last, { press: 'negate' })).toBe(toExact(negated.value))
        },
      ),
    )
  })

  // Delete is a step back, not just a character out of a literal: emptying the literal
  // unwinds the operator, then the operand under it, and enough of them reach the
  // beginning from wherever the calculator was.
  it('unwinds a calculation being built, all the way back to the beginning', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 40 }), (pressed) => {
        const built = fold(pressed)
        fc.pre(built.session.status.status === 'idle')
        const deletes = Array.from({ length: 60 }, (): Key => ({ press: 'backspace' }))
        expect(deletes.reduce(press, built).session).toEqual(initial)
      }),
    )
  })

  it('steps out of a committed operator rather than stopping at it', () => {
    const built = fold([...typed('12'), { press: 'operator', operator: 'add' }, ...typed('34')])
    const erase = (run: Run, times: number): Run =>
      Array.from({ length: times }, (): Key => ({ press: 'backspace' })).reduce(press, run)

    expect(current(erase(built, 2).session)).toBe('0')
    expect(current(erase(built, 3).session)).toBe('12')
    expect(erase(built, 3).session.pending.some).toBe(false)
    expect(erase(built, 4).session).toEqual(initial)
  })

  // Nothing orders a keypress against a request already in flight, so an answer can
  // land on a session that has moved on — after an AC, or after a second request.
  it('ignores an answer the session is no longer waiting for', () => {
    fc.assert(
      fc.property(
        fc.array(keys, { maxLength: 40 }),
        fc.oneof(
          fc.constant<Outcome>({ ok: true, result: '99' }),
          fc.constant<Outcome>({ ok: false, error: { code: 'UNREACHABLE', message: 'gone' } }),
        ),
        (pressed, late) => {
          const settled = fold(pressed).session
          fc.pre(settled.status.status !== 'awaiting')
          expect(applyOutcome(settled, late)).toEqual(settled)
        },
      ),
    )
  })
})
