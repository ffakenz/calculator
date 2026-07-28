import type { Key, Operator } from './key'
import type { Awaiting, Session } from './session'

/**
 * What the calculator is right now, in the order of what each offers: every mode
 * admits everything the modes before it admit (ADR 13). The nesting is a property of
 * this one list rather than a claim held between three separate tables, so no edit
 * here can produce a mode that takes something away from the one below it.
 *
 * `scientific` adds parentheses and whole expressions rather than operators, so it
 * admits what `extended` does until its parser lands.
 */
export const MODES = ['basic', 'extended', 'scientific'] as const

export type Mode = (typeof MODES)[number]

export const initial: Mode = 'basic'

const rank = (mode: Mode): number => MODES.indexOf(mode)

/**
 * The mode each operator first becomes reachable in. Exhaustive over the contract's
 * operators (ADR 7), so an operator added to docs/api-spec.yml has to be placed in a
 * mode before this compiles — the same tripwire the keypad's faces are behind.
 */
const INTRODUCED: Readonly<Record<Operator, Mode>> = {
  add: 'basic',
  subtract: 'basic',
  multiply: 'basic',
  divide: 'basic',
  power: 'extended',
}

export const admits = (mode: Mode, operator: Operator): boolean => rank(INTRODUCED[operator]) <= rank(mode)

/**
 * The operators a key can put on the wire, the calculator's own calls included: a
 * percent divides, a sign flip subtracts, and the one-key powers raise (ADR 14).
 * Equals sends whatever operator was already pending rather than one of its own, so
 * it contributes none — it can never reach past the mode the pending one came from.
 */
const sends = (key: Key): readonly Operator[] => {
  switch (key.press) {
    case 'operator':
      return [key.operator]
    case 'raise':
      return ['power']
    case 'percent':
      return ['divide']
    case 'negate':
      return ['subtract']
    case 'digit':
    case 'point':
    case 'equals':
    case 'backspace':
    case 'clear':
      return []
  }
}

/**
 * A mode offers exactly the keys whose calls it admits. The keypad is derived from the
 * operator table rather than listed beside it, so a key cannot be offered in a mode
 * that would refuse what pressing it sends.
 */
export const admitsKey = (mode: Mode, key: Key): boolean =>
  sends(key).every((operator) => admits(mode, operator))

/**
 * Scientific needs parentheses and whole expressions over a parser that does not exist
 * yet, so the lever's travel stops before it. The union carries all three so the keypad
 * and this predicate are total, and so the parser has a seam to land in (ADR 13).
 */
export const arrived = (mode: Mode): boolean => mode !== 'scientific'

/**
 * The operators standing in the way of a switch to `mode` — empty exactly when the
 * session can be kept. Those it looks at are the ones the session could still act on:
 * the pending operation, the repeat equals would replay, and a calculation in flight.
 *
 * `last` is deliberately not among them. The pill is a spent record — nothing can act
 * on it — and a mode change clears neither it nor the tape, both of which keep
 * calculations the narrower keypad could not compose again (ADR 13).
 */
export const blocking = (mode: Mode, session: Session): readonly Operator[] =>
  live(session).filter((operator) => !admits(mode, operator))

export const expressible = (mode: Mode, session: Session): boolean =>
  blocking(mode, session).length === 0

const live = (session: Session): readonly Operator[] => [
  ...(session.pending.some ? [session.pending.value.operator] : []),
  ...(session.repeat.some ? [session.repeat.value.operator] : []),
  ...(session.status.status === 'awaiting' ? inFlight(session.status.awaiting) : []),
]

/**
 * A calculation in flight names **two** operators when an operator confirmed it: the one
 * being computed, and the one waiting to become pending once the answer lands. Reading
 * only the first would let a narrowing through while a confirmation is in the air, and
 * the answer would then install an operator the narrower mode does not offer.
 */
const inFlight = (awaiting: Awaiting): readonly Operator[] =>
  awaiting.then === 'hold'
    ? [awaiting.calculation.operator, awaiting.operator]
    : [awaiting.calculation.operator]
