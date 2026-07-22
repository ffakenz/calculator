import { parseRational, toExact, type Rational } from '../src/domain/rational'
import type { Operator } from '../src/domain/key'
import type { Outcome } from '../src/domain/outcome'
import type { Calculator } from '../src/api/calculator'
import type { components } from '../src/api/schema'

type Calculation = components['schemas']['BinaryOperation']

/**
 * An exact-rational stand-in for the backend, so a whole key sequence can be driven
 * without I/O and checked against arithmetic done independently. It answers the same
 * union the real service does, division by zero included.
 */
export const evaluateExactly = (calculation: Calculation): Outcome => {
  const left = parseRational(calculation.left)
  const right = parseRational(calculation.right)
  if (!left.some || !right.some) {
    return { ok: false, error: { code: 'MALFORMED_INPUT', message: 'not a number' } }
  }
  const value = arithmetic(calculation.operator, left.value, right.value)
  return value.some
    ? { ok: true, result: toExact(value.value) }
    : { ok: false, error: { code: 'DIVISION_BY_ZERO', message: 'division by zero' } }
}

export const exactCalculator: Calculator = (calculation) => Promise.resolve(evaluateExactly(calculation))

export const unreachableCalculator: Calculator = () =>
  Promise.resolve({ ok: false, error: { code: 'UNREACHABLE', message: 'the calculator service could not be reached' } })

export const arithmetic = (
  operator: Operator,
  a: Rational,
  b: Rational,
): { some: true; value: Rational } | { some: false } => {
  switch (operator) {
    case 'add':
      return ratio(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator)
    case 'subtract':
      return ratio(a.numerator * b.denominator - b.numerator * a.denominator, a.denominator * b.denominator)
    case 'multiply':
      return ratio(a.numerator * b.numerator, a.denominator * b.denominator)
    case 'divide':
      return b.numerator === 0n
        ? { some: false }
        : ratio(a.numerator * b.denominator, a.denominator * b.numerator)
  }
}

const ratio = (numerator: bigint, denominator: bigint): { some: true; value: Rational } => {
  const negative = denominator < 0n
  const parsed = parseRational(`${negative ? -numerator : numerator}/${negative ? -denominator : denominator}`)
  if (!parsed.some) throw new Error('the stand-in produced a value it cannot spell')
  return { some: true, value: parsed.value }
}
