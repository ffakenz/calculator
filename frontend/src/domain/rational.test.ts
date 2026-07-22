import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { parseRational, toDecimal, toExact, type Rational } from './rational'
import { patternOf } from '../../test/contract'

const rationals: fc.Arbitrary<Rational> = fc
  .tuple(fc.bigInt({ min: -1_000_000n, max: 1_000_000n }), fc.bigInt({ min: 1n, max: 1_000_000n }))
  .map(([numerator, denominator]) => ({ numerator, denominator }))

const places = fc.integer({ min: 0, max: 20 })

// Cross-multiplied, so that equality does not lean on the normalisation under test.
const equal = (a: Rational, b: Rational): boolean =>
  a.numerator * b.denominator === b.numerator * a.denominator

const truncateTowardZero = (r: Rational, places: number): Rational => {
  const scale = 10n ** BigInt(places)
  return { numerator: (r.numerator * scale) / r.denominator, denominator: scale }
}

const parsed = (text: string): Rational => {
  const value = parseRational(text)
  if (!value.some) throw new Error(`unparseable: ${text}`)
  return value.value
}

describe('rendering an exact rational as a decimal (ADR 6)', () => {
  it('shows the exact truncation toward zero, and marks anything left over', () => {
    fc.assert(
      fc.property(rationals, places, (value, places) => {
        const text = toDecimal(value, places)
        const marked = text.endsWith('…')
        const shown = parsed(marked ? text.slice(0, -1) : text)
        const cut = truncateTowardZero(value, places)

        expect(equal(shown, cut)).toBe(true)
        expect(marked).toBe(!equal(cut, value))
      }),
    )
  })

  it('never shows a trailing zero or a bare decimal point', () => {
    fc.assert(
      fc.property(rationals, places, (value, places) => {
        const digits = toDecimal(value, places).replace('…', '')
        expect(digits).not.toMatch(/\.\d*0$/)
        expect(digits).not.toMatch(/\.$/)
      }),
    )
  })
})

describe('the exact spelling', () => {
  it('round-trips, and is a result the contract could have sent', () => {
    const results = patternOf('RationalString')
    fc.assert(
      fc.property(rationals, (value) => {
        const exact = toExact(value)
        expect(exact).toMatch(results)
        expect(equal(parsed(exact), value)).toBe(true)
      }),
    )
  })
})

describe('parsing', () => {
  it('accepts exactly the operands the contract admits', () => {
    const operands = patternOf('OperandString')
    fc.assert(
      fc.property(
        fc.oneof(
          fc.stringMatching(/^-?\d{1,6}(\.\d{1,6}|\/[1-9]\d{0,5})?$/),
          fc.string({ unit: fc.constantFrom(...'0123456789.-+/e x'.split('')) }),
        ),
        (candidate) => {
          expect(parseRational(candidate).some).toBe(operands.test(candidate))
        },
      ),
    )
  })

  it('reads a fraction as numerator over denominator, whatever the leading zeros', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^-?\d{1,4}$/),
        fc.stringMatching(/^[1-9]\d{0,3}$/),
        (numerator, denominator) => {
          expect(
            equal(parsed(`${numerator}/${denominator}`), {
              numerator: BigInt(numerator),
              denominator: BigInt(denominator),
            }),
          ).toBe(true)
        },
      ),
    )
  })
})
