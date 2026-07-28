import { initial, type Awaiting, type Calculation, type Session } from './session'
import type { Failure, Outcome } from './outcome'

/**
 * What happened, in the order it happened. A mark is where the user threw the working
 * state away — it separates what came before from what came after, and removes nothing.
 */
export type Entry =
  | { readonly entry: 'calculation'; readonly calculation: Calculation; readonly result: string }
  | { readonly entry: 'failure'; readonly calculation: Calculation; readonly error: Failure }
  | { readonly entry: 'mark' }

export type History = readonly Entry[]

export const empty: History = []

/**
 * A mark is only worth drawing between two things, so it neither leads the tape nor
 * follows another mark. Everything else always appends: the tape is a record, and a
 * record that rewrites itself is not one.
 */
export const record = (history: History, entry: Entry): History => {
  if (entry.entry !== 'mark') return [...history, entry]
  const last = history[history.length - 1]
  if (last === undefined || last.entry === 'mark') return history
  return [...history, entry]
}

/**
 * A key marks the tape when it threw structure away: an operator unwound out of the
 * pending calculation, or the whole session reset to its beginning. `reduce` returns the
 * `initial` constant in that second case, which is what makes the identity check sound —
 * the same discipline the component relies on to leave an ignored key alone.
 */
export const afterKey = (history: History, before: Session, after: Session): History => {
  const unwound = before.pending.some && !after.pending.some
  const reset = after === initial && before !== initial
  return unwound || reset ? record(history, { entry: 'mark' }) : history
}

/**
 * Only what the user composed reaches the tape. The percent and sign-flip calls the
 * calculator issues on their behalf are `substitute`, and stay off it. A one-key power
 * is `transform` — the user asked for that calculation, so it belongs on the tape even
 * though it replaces the display the same way (ADR 13).
 */
export const afterOutcome = (history: History, awaiting: Awaiting, outcome: Outcome): History => {
  switch (awaiting.then) {
    case 'hold':
    case 'settle':
    case 'transform':
      return record(
        history,
        outcome.ok
          ? { entry: 'calculation', calculation: awaiting.calculation, result: outcome.result }
          : { entry: 'failure', calculation: awaiting.calculation, error: outcome.error },
      )
    case 'substitute':
      return history
  }
}
