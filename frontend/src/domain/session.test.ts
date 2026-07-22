import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { applyOutcome, current, initial, reduce, type Session } from './session'
import { parseRational, toExact } from './rational'
import type { Digit, Key, Operator } from './key'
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

const digits = fc.constantFrom<Digit[]>('0', '1', '2', '3', '4', '5', '6', '7', '8', '9')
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
  Array.from(text).map((digit) => ({ press: 'digit', digit }) as Key)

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

  it('accepts only minus as the very first operator, over a leading zero', () => {
    fc.assert(
      fc.property(operators, (operator) => {
        const run = fold([{ press: 'operator', operator }])
        if (operator === 'subtract') {
          expect(fold([{ press: 'operator', operator }, ...typed('5'), { press: 'equals' }]).session).toMatchObject({
            display: { showing: 'value', value: '-5' },
          })
        } else {
          expect(run.session).toEqual(initial)
        }
      }),
    )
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

  it('repeats the last operation when equals is pressed again', () => {
    const run = fold([...typed('2'), { press: 'operator', operator: 'add' }, ...typed('3'), { press: 'equals' }])
    expect(current(run.session)).toBe('5')
    expect(current(press(run, { press: 'equals' }).session)).toBe('8')
  })

  it('holds a failure until it is cleared', () => {
    const failed = fold([...typed('1'), { press: 'operator', operator: 'divide' }, ...typed('0'), { press: 'equals' }])
    expect(failed.session.status).toMatchObject({ status: 'failed', error: { code: 'DIVISION_BY_ZERO' } })

    const ignored = press(failed, { press: 'digit', digit: '7' })
    expect(ignored.session).toEqual(failed.session)
    expect(press(failed, { press: 'clear' }).session).toEqual(initial)
  })
})
