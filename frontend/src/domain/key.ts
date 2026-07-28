import type { components } from '../api/schema'

/**
 * The operators come from the generated contract types (ADR 7), so the keypad can
 * only offer operations the endpoint admits — adding a key the backend does not
 * serve would not compile.
 */
export type Operator = components['schemas']['Operator']

/**
 * The digits as values, with the type read off them. Derived rather than written twice,
 * so the union and the list cannot drift apart — and so nothing has to assert that a
 * string is one of them.
 */
export const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const

export type Digit = (typeof DIGITS)[number]

export const isDigit = (key: string): key is Digit => DIGITS.some((digit) => digit === key)

/**
 * The exponents the one-key shorthands raise by: x², x³, √ and 1/x are x^2, x^3,
 * x^(1/2) and x^-1 (ADR 14). Each is spelled the way the operand grammar admits, so a
 * shorthand costs one call and no arithmetic on this side (ADR 10).
 */
export const EXPONENTS = ['2', '3', '1/2', '-1'] as const

export type Exponent = (typeof EXPONENTS)[number]

/**
 * Every key of the physical calculator, as a closed union: the session's fold is a
 * total function over this alphabet, so there is no keypress it has no answer for.
 * Which of them a keypad offers is the mode's business, not the fold's — `reduce`
 * answers for all of them whatever mode is showing (ADR 13).
 */
export type Key =
  | { readonly press: 'digit'; readonly digit: Digit }
  | { readonly press: 'point' }
  | { readonly press: 'operator'; readonly operator: Operator }
  | { readonly press: 'equals' }
  | { readonly press: 'percent' }
  | { readonly press: 'negate' }
  | { readonly press: 'raise'; readonly exponent: Exponent }
  | { readonly press: 'backspace' }
  | { readonly press: 'clear' }
