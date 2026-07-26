import { none, some, type Option } from './option'
import * as entry from './entry'
import type { Entry } from './entry'
import type { Key, Operator } from './key'
import type { Failure, Outcome } from './outcome'
import type { components } from '../api/schema'

export type Calculation = components['schemas']['BinaryOperation']

/**
 * What the display is holding, and — the load-bearing part — whether it counts as an
 * operand for the operation waiting on one.
 *
 * `fresh` is the untouched zero the calculator starts on; it is distinct from a
 * computed zero because a sign flip there is an edit that produces −0 to type onto,
 * where on an answered value it would be a subtraction. `typing` is a literal being
 * edited. The two value cases both show a number the endpoint sent,
 * and differ in what the *next* operator should do with it: a `held` value is the left
 * operand already committed to the pending operation, so an operator there has nothing
 * to confirm and replaces the operator instead; an `answered` value — what a percent or
 * a sign flip produces — is the right operand, so an operator there must confirm with
 * it rather than drop it.
 */
export type Showing =
  | { readonly showing: 'fresh' }
  | { readonly showing: 'typing'; readonly entry: Entry }
  | { readonly showing: 'held'; readonly value: string }
  | { readonly showing: 'answered'; readonly value: string }

/**
 * What a result is wanted for — decided when the calculation is sent, applied when it
 * lands. `substitute` and `transform` do the same thing to the display and differ in
 * whose calculation it was: a percent or a sign flip is a call the calculator issues on
 * the user's behalf while building something else, where a one-key power is the thing
 * the user asked for. Only the second is theirs to keep, so only it reaches the pill
 * and the tape (ADR 13).
 */
type Reason =
  | { readonly then: 'hold'; readonly operator: Operator }
  | { readonly then: 'settle' }
  | { readonly then: 'substitute' }
  | { readonly then: 'transform' }

export type Awaiting = Reason & { readonly calculation: Calculation }

export type Status =
  | { readonly status: 'idle' }
  | { readonly status: 'awaiting'; readonly awaiting: Awaiting }
  | { readonly status: 'failed'; readonly error: Failure }

/**
 * A left operand and the operator waiting on its right. The two are held together
 * because neither means anything alone — which is also why two operators can never
 * be pending at once. `restore` is what the display was showing when the operator froze
 * it, so deleting that operator is a step back rather than a step sideways: a literal
 * comes back as the literal it was, still editable, and a computed answer comes back as
 * an answer.
 */
type Pending = {
  readonly left: string
  readonly operator: Operator
  readonly restore: Showing
}

export type Session = Readonly<{
  display: Showing
  pending: Option<Pending>
  /**
   * The last calculation equals settled, kept whole: its operator and right operand
   * are what a second equals replays.
   */
  repeat: Option<Calculation>
  /**
   * The last calculation the user composed — an operator confirming one, or an equals
   * settling one. The percent and sign-flip calls the calculator issues on their behalf
   * are not theirs and do not land here. This is what the display shows above the result.
   */
  last: Option<Calculation>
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
  last: none,
  status: { status: 'idle' },
}

/** The operand the display is holding — always spellable for the contract. */
export const current = (session: Session): string => {
  switch (session.display.showing) {
    case 'fresh':
      return '0'
    case 'typing':
      return entry.operand(session.display.entry)
    case 'held':
    case 'answered':
      return session.display.value
  }
}

/** Whether what is showing is an operand the pending operation can be confirmed with. */
export const isOperand = (display: Showing): boolean =>
  display.showing === 'typing' || display.showing === 'answered'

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
      return erase(session)
    case 'operator':
      return operate(session, key.operator)
    case 'equals':
      return settle(session)
    case 'percent':
      return send(session, calculation('divide', current(session), '100'), { then: 'substitute' })
    // x², x³, √ and 1/x are one power each against a constant exponent (ADR 14), so a
    // shorthand is an ordinary chained call and this side still does no arithmetic.
    case 'raise':
      return send(session, calculation('power', current(session), key.exponent), { then: 'transform' })
  }
}

export const applyOutcome = (session: Session, outcome: Outcome): Session => {
  if (session.status.status !== 'awaiting') return session
  if (!outcome.ok) return { ...session, status: { status: 'failed', error: outcome.error } }

  const idle = { ...session, status: { status: 'idle' } as const }
  switch (session.status.awaiting.then) {
    // The answer becomes the left operand of the operator that confirmed it, so the
    // display and `pending.left` are two names for one number and an operator pressed
    // now has nothing to confirm.
    case 'hold':
      return {
        ...idle,
        display: { showing: 'held', value: outcome.result },
        pending: some({
          left: outcome.result,
          operator: session.status.awaiting.operator,
          // The answer is what this operator froze — deleting it hands back the number
          // that was computed, not the literal that went into computing it.
          restore: { showing: 'answered', value: outcome.result },
        }),
        last: some(session.status.awaiting.calculation),
      }
    case 'settle':
      return {
        ...idle,
        display: { showing: 'answered', value: outcome.result },
        pending: none,
        last: some(session.status.awaiting.calculation),
      }
    // A percent or a sign flip leaves the pending operation alone and replaces what is
    // showing, which makes the answer that operation's right operand.
    case 'substitute':
      return { ...idle, display: { showing: 'answered', value: outcome.result } }
    // A one-key power does the same to the display — 5 + 9 √ leaves the 5 + waiting on
    // the 3 — but the calculation was the user's own, so it lands in the pill too.
    case 'transform':
      return {
        ...idle,
        display: { showing: 'answered', value: outcome.result },
        last: some(session.status.awaiting.calculation),
      }
  }
}

/**
 * An operator both confirms and continues. With a number typed since the last one it
 * closes the pending calculation and holds the new operator for the answer; with
 * nothing typed since, there is nothing to confirm, so it replaces the operator
 * instead — which is why the same operator twice, or two in a row, is one operator.
 */
const operate = (session: Session, operator: Operator): Step => {
  if (session.pending.some && isOperand(session.display)) {
    const { left, operator: pendingOperator } = session.pending.value
    return send(session, calculation(pendingOperator, left, current(session)), { then: 'hold', operator })
  }
  if (session.pending.some) return quiet({ ...session, pending: some({ ...session.pending.value, operator }) })
  // Nothing is pending, so whatever is showing becomes the left operand — the starting
  // zero included. That is where a leading minus gets its meaning: 0 − n is −n.
  return quiet({
    ...session,
    display: held(session),
    pending: some({ left: current(session), operator, restore: session.display }),
  })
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
 * Delete takes one step back, whatever the last step was. Inside a literal that is one
 * character, and emptying it reaches zero. Pressing on from there keeps unwinding the
 * calculation being built rather than doing nothing: the operator goes first, leaving
 * the left operand showing, and the operand goes next, which is the beginning again.
 */
const erase = (session: Session): Step => {
  if (session.display.showing === 'typing' && !entry.isBlank(session.display.entry)) {
    return quiet({ ...session, display: typing(session.display.entry, entry.backspace) })
  }
  if (session.pending.some) {
    return quiet({
      ...session,
      display: session.pending.value.restore,
      pending: none,
      // Unwinding past an operator is not the place to remember one for equals to replay.
      repeat: none,
    })
  }
  return quiet(initial)
}

/**
 * While a literal is being typed the sign is part of it, so flipping it is an edit —
 * it has to be, or the digits after it could not be typed. Once a value has been
 * answered there is nothing left to edit, and negating it is arithmetic like any
 * other: the endpoint is asked.
 */
const negate = (session: Session): Step => {
  if (session.display.showing === 'held' || session.display.showing === 'answered') {
    return send(session, calculation('subtract', '0', session.display.value), { then: 'substitute' })
  }
  return quiet({ ...session, display: typing(editable(session), entry.negate) })
}

const send = (session: Session, calculation: Calculation, reason: Reason): Step => ({
  session: { ...session, status: { status: 'awaiting', awaiting: { ...reason, calculation } } },
  command: { run: 'evaluate', calculation },
})

/**
 * One value, shared. The edge watches the command for changes, so allocating a fresh
 * "nothing to do" on every keypress would restart it — and cancel whatever it had in
 * flight. Identity changing must mean a new calculation was issued.
 */
export const NOTHING: Command = { run: 'none' }

const quiet = (session: Session): Step => ({ session, command: NOTHING })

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
const held = (session: Session): Showing => ({ showing: 'held', value: current(session) })
