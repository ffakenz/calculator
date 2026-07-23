import { none, some, type Option } from './option'

/**
 * An exact rational in lowest terms, with a positive denominator. Every value comes
 * from parseRational, so a Rational's existence proves it is a number — the frontend
 * holds the same invariant the backend's `Number` does.
 */
export type Rational = { readonly numerator: bigint; readonly denominator: bigint }

/**
 * The operand grammar of the contract (ADR 10): a decimal, as a person types it, or
 * an exact rational, as the endpoint answers. Both are read here, because the display
 * renders whichever the session is holding.
 *
 * The *language* is the contract's, and a property holds this to `OperandString`'s
 * pattern read from docs/api-spec.yml at test runtime. The *capture groups* are this
 * side's own business, which is why the backend's copy of this expression looks
 * different: it hands a decimal to `big.Rat` whole and so pulls out less, where the
 * fraction digits are separated here because the value is built from them below.
 */
const operandGrammar = /^(-?\d+)(?:\.(\d+)|\/([1-9]\d*))?$/

const TRUNCATION_MARKER = '…'

export const parseRational = (text: string): Option<Rational> => {
  const spelling = operandGrammar.exec(text)
  if (spelling === null) return none
  const [, whole, fraction, denominator] = spelling
  // The grammar makes the first group mandatory, so this cannot be missing — and if
  // it ever were, the honest answer is "not a number", not a silently invented zero.
  if (whole === undefined) return none
  if (denominator !== undefined) return some(ratio(BigInt(whole), BigInt(denominator)))
  if (fraction === undefined) return some(ratio(BigInt(whole), 1n))
  // "-3.5" is -35/10: the sign distributes over the concatenated digits, so the
  // minus needs no separate handling.
  return some(ratio(BigInt(whole + fraction), 10n ** BigInt(fraction.length)))
}

/** The exact spelling — an integer or `numerator/denominator`, as results cross the wire. */
export const toExact = ({ numerator, denominator }: Rational): string =>
  denominator === 1n ? `${numerator}` : `${numerator}/${denominator}`

/**
 * The decimal to show (ADR 6): at most `places` places, truncated toward zero rather
 * than rounded, trailing zeros dropped, and a marker when the exact value carries
 * digits past the cut. Every digit shown is therefore an exact prefix of the true
 * value, never a rounded lie.
 */
export const toDecimal = ({ numerator, denominator }: Rational, places: number): string => {
  const sign = numerator < 0n ? '-' : ''
  const magnitude = numerator < 0n ? -numerator : numerator

  let remainder = magnitude % denominator
  let digits = ''
  for (let place = 0; place < places && remainder !== 0n; place += 1) {
    remainder *= 10n
    digits += (remainder / denominator).toString()
    remainder %= denominator
  }

  const shown = digits.replace(/0+$/, '')
  const fraction = shown === '' ? '' : `.${shown}`
  const marker = remainder === 0n ? '' : TRUNCATION_MARKER
  return `${sign}${magnitude / denominator}${fraction}${marker}`
}

// The grammar's denominator is at least 1, so the divisor is too — gcd(n, d) is d
// itself when n is zero, and never zero otherwise.
const ratio = (numerator: bigint, denominator: bigint): Rational => {
  const divisor = greatestCommonDivisor(numerator < 0n ? -numerator : numerator, denominator)
  return { numerator: numerator / divisor, denominator: denominator / divisor }
}

const greatestCommonDivisor = (a: bigint, b: bigint): bigint => (b === 0n ? a : greatestCommonDivisor(b, a % b))
