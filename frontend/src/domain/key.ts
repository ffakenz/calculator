import type { components } from '../api/schema'

/**
 * The operators come from the generated contract types (ADR 7), so the keypad can
 * only offer operations the endpoint admits — adding a key the backend does not
 * serve would not compile.
 */
export type Operator = components['schemas']['Operator']

export type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'

/**
 * Every key of the physical calculator, as a closed union: the session's fold is a
 * total function over this alphabet, so there is no keypress it has no answer for.
 */
export type Key =
  | { readonly press: 'digit'; readonly digit: Digit }
  | { readonly press: 'point' }
  | { readonly press: 'operator'; readonly operator: Operator }
  | { readonly press: 'equals' }
  | { readonly press: 'percent' }
  | { readonly press: 'negate' }
  | { readonly press: 'backspace' }
  | { readonly press: 'clear' }
