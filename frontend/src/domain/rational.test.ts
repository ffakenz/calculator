import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { parseRational, toDecimal, toExact, type Rational } from './rational'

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

/** The three shapes the operand grammar admits: an integer, a decimal, a fraction. */
const operandSpellings = fc.oneof(
  fc.stringMatching(/^-?\d{1,6}$/),
  fc.stringMatching(/^-?\d{1,6}\.\d{1,6}$/),
  fc.stringMatching(/^-?\d{1,6}\/[1-9]\d{0,5}$/),
)

// A zero denominator is unspellable, which is what makes 1/0 malformed input rather than
// a division by zero (ADR 10); an exponent or a base prefix is a number to some other
// grammar but not to this one.
const CORRUPTIONS: readonly ((operand: string) => string)[] = [
  (operand) => `${operand}/0`,
  (operand) => `${operand}/02`,
  (operand) => `/${operand}`,
  (operand) => `${operand}e5`,
  (operand) => `0x${operand}`,
  (operand) => `${operand}.`,
  (operand) => `+${operand}`,
  (operand) => ` ${operand}`,
  (operand) => `${operand} `,
  () => '',
]

// The corruptions above bring in characters the grammar has no use for. These misuse the
// grammar's *own* — a point or a slash in a place it does not admit, a sign with nothing
// under it — which nothing else here reaches, and which matters because parseRational is
// what entry, session and the port all ask whether something is an operand.
const NON_OPERANDS: readonly string[] = [
  '.5',
  '-',
  '--5',
  '1.2.3',
  '1..2',
  '5/',
  '1/2/3',
  '1/-2',
  '1-2',
  '5-',
  '-.5',
  '1./2',
]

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
  // That this spelling is one the endpoint would accept back (ADR 10) is a claim about
  // the service, so the integration suite makes it against the service itself.
  it('round-trips through the parser', () => {
    fc.assert(
      fc.property(rationals, (value) => {
        expect(equal(parsed(toExact(value)), value)).toBe(true)
      }),
    )
  })
})

describe('parsing', () => {
  // Whether this predicate admits *exactly* what the endpoint admits is the integration
  // suite's property, where the service answers it. These are the corruptions the
  // grammar exists to refuse, and they are what keeps the predicate from going vacuous
  // between runs of that suite — everything above leans on it to mean something.
  it('refuses what is not an operand', () => {
    for (const candidate of NON_OPERANDS) {
      expect(parseRational(candidate).some, `${candidate} is not an operand`).toBe(false)
    }

    fc.assert(
      fc.property(operandSpellings, fc.nat(), fc.constantFrom(...'exz+ ,'), (operand, index, stray) => {
        expect(parseRational(operand).some).toBe(true)

        for (const corrupt of CORRUPTIONS) {
          expect(parseRational(corrupt(operand)).some).toBe(false)
        }

        const at = index % (operand.length + 1)
        expect(parseRational(`${operand.slice(0, at)}${stray}${operand.slice(at)}`).some).toBe(false)
      }),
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
