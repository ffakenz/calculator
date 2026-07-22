import { none, some, type Option } from './option'
import * as entry from './entry'
import type { Entry } from './entry'
import type { Key, Operator } from './key'
import type { Failure, Outcome } from './outcome'
import type { components } from '../api/schema'

type Calculation = components['schemas']['BinaryOperation']

/**
 * What the display is holding: the untouched zero the calculator starts on, a literal
 * being typed, or a value the endpoint answered with. `fresh` is distinct from a
 * computed zero because the first operator is only allowed to be a minus.
 */
export type Showing =
  | { readonly showing: 'fresh' }
  | { readonly showing: 'typing'; readonly entry: Entry }
  | { readonly showing: 'value'; readonly value: string }

/** What a result is wanted for — decided when the calculation is sent, applied when it lands. */
type Awaiting =
  | { readonly then: 'hold'; readonly operator: Operator }
  | { readonly then: 'settle' }
  | { readonly then: 'substitute' }

export type Status =
  | { readonly status: 'idle' }
  | { readonly status: 'awaiting'; readonly awaiting: Awaiting }
  | { readonly status: 'failed'; readonly error: Failure }

/**
 * A left operand and the operator waiting on its right. The two are held together
 * because neither means anything alone — which is also why two operators can never
 * be pending at once.
 */
type Pending = { readonly left: string; readonly operator: Operator }

export type Session = Readonly<{
  display: Showing
  pending: Option<Pending>
  /**
   * The last calculation equals settled, kept whole: its operator and right operand
   * are what a second equals replays, and all three parts are what the display shows
   * on the line above the result.
   */
  repeat: Option<Calculation>
  status: Status
}>

/**
 * Effects are described, never performed: the fold returns the calculation to send
 * and the caller decides how to send it, so the whole of the calculator's behaviour
 * can be driven — and proven — without any I/O.
 */
export type Command = { readonly run: 'none' } | { readonly run: 'evaluate'; readonly calculation: Calculation }

export type Step = { readonly session: Session; readonly command: Command }

export const initial: Session = {
  display: { showing: 'fresh' },
  pending: none,
  repeat: none,
  status: { status: 'idle' },
}

/** The operand the display is holding — always spellable for the contract. */
export const current = (session: Session): string => {
  switch (session.display.showing) {
    case 'fresh':
      return '0'
    case 'typing':
      return entry.operand(session.display.entry)
    case 'value':
      return session.display.value
  }
}

export const reduce = (session: Session, key: Key): Step => {
  // AC always answers, so a request that never comes back cannot strand the keypad.
  if (key.press === 'clear') return quiet(initial)
  // A failure is held until it is acknowledged, and a request in flight owns the
  // display until it lands; either way the rest of the keypad is inert.
  if (session.status.status !== 'idle') return quiet(session)

  switch (key.press) {
    case 'digit':
      return quiet({ ...session, display: typing(editable(session), (e) => entry.digit(e, key.digit)) })
    case 'point':
      return quiet({ ...session, display: typing(editable(session), entry.point) })
    case 'negate':
      return negate(session)
    case 'backspace':
      return quiet(
        session.display.showing === 'typing'
          ? { ...session, display: typing(session.display.entry, entry.backspace) }
          : session,
      )
    case 'operator':
      return operate(session, key.operator)
    case 'equals':
      return settle(session)
    case 'percent':
      return send(session, calculation('divide', current(session), '100'), { then: 'substitute' })
  }
}

export const applyOutcome = (session: Session, outcome: Outcome): Session => {
  if (session.status.status !== 'awaiting') return session
  if (!outcome.ok) return { ...session, status: { status: 'failed', error: outcome.error } }

  const display = { showing: 'value', value: outcome.result } as const
  const settled = { ...session, display, status: { status: 'idle' } as const }
  switch (session.status.awaiting.then) {
    case 'hold':
      return { ...settled, pending: some({ left: outcome.result, operator: session.status.awaiting.operator }) }
    case 'settle':
      return { ...settled, pending: none }
    case 'substitute':
      return settled
  }
}

/**
 * An operator both confirms and continues. With a number typed since the last one it
 * closes the pending calculation and holds the new operator for the answer; with
 * nothing typed since, there is nothing to confirm, so it replaces the operator
 * instead — which is why the same operator twice, or two in a row, is one operator.
 */
const operate = (session: Session, operator: Operator): Step => {
  if (session.display.showing === 'typing' && session.pending.some) {
    const { left, operator: pendingOperator } = session.pending.value
    return send(session, calculation(pendingOperator, left, current(session)), { then: 'hold', operator })
  }
  if (session.pending.some) return quiet({ ...session, pending: some({ ...session.pending.value, operator }) })
  // Nothing has been entered yet, so the leading operand is zero — and the only
  // operator that means anything against it is the one that makes a number negative.
  if (session.display.showing === 'fresh' && operator !== 'subtract') return quiet(session)
  return quiet({ ...session, display: held(session), pending: some({ left: current(session), operator }) })
}

/**
 * Equals closes the pending calculation, taking whatever is showing as the right
 * operand when nothing was typed after the operator. Pressing it again replays the
 * last operation against the new result, the way a physical calculator does.
 */
const settle = (session: Session): Step => {
  const right = current(session)
  if (session.pending.some) {
    const { left, operator } = session.pending.value
    const settled = calculation(operator, left, right)
    return send({ ...session, repeat: some(settled) }, settled, { then: 'settle' })
  }
  if (session.repeat.some) {
    const { operator, right: remembered } = session.repeat.value
    const replayed = calculation(operator, right, remembered)
    return send({ ...session, repeat: some(replayed) }, replayed, { then: 'settle' })
  }
  return quiet(session)
}

/**
 * While a literal is being typed the sign is part of it, so flipping it is an edit —
 * it has to be, or the digits after it could not be typed. Once a value has been
 * answered there is nothing left to edit, and negating it is arithmetic like any
 * other: the endpoint is asked.
 */
const negate = (session: Session): Step => {
  if (session.display.showing === 'value') {
    return send(session, calculation('subtract', '0', session.display.value), { then: 'substitute' })
  }
  return quiet({ ...session, display: typing(editable(session), entry.negate) })
}

const send = (session: Session, calculation: Calculation, awaiting: Awaiting): Step => ({
  session: { ...session, status: { status: 'awaiting', awaiting } },
  command: { run: 'evaluate', calculation },
})

const quiet = (session: Session): Step => ({ session, command: { run: 'none' } })

const calculation = (operator: Operator, left: string, right: string): Calculation => ({
  kind: 'binary',
  operator,
  left,
  right,
})

/** A digit lands on the literal being typed, or starts a new one over what is showing. */
const editable = (session: Session): Entry =>
  session.display.showing === 'typing' ? session.display.entry : entry.blank

const typing = (from: Entry, edit: (e: Entry) => Entry): Showing => ({ showing: 'typing', entry: edit(from) })

/** Committing an operator freezes what was typed, so the display stops being editable. */
const held = (session: Session): Showing => ({ showing: 'value', value: current(session) })
