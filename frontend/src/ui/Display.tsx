import { isBlank, text } from '../domain/entry'
import { none, some, type Option } from '../domain/option'
import type { Failure } from '../domain/outcome'
import { parseRational, toDecimal, toExact } from '../domain/rational'
import { isOperand, type Calculation, type Session, type Showing } from '../domain/session'
import { OPERATOR_FACES } from './layout'

type Props = Readonly<{
  session: Session
  decimals: number
  exact: boolean
  onToggleExact: () => void
}>

export const Display = ({ session, decimals, exact, onToggleExact }: Props) => {
  const failure: Option<Failure> =
    session.status.status === 'failed' ? some(session.status.error) : none
  const shown = displayOf(session, decimals, exact)

  return (
    <div className="flex flex-col items-end gap-1 px-2 pt-4 pb-5">
      {/* Tall enough for the pill at its largest, so the first result does not push the
          keypad down. Left-padded clear of the clock button Calculator.tsx positions over
          this corner, so a long pill can grow toward it without ever reaching it. */}
      <div aria-label="previous" className="flex h-8 w-full items-center justify-end pl-10">
        {session.last.some && (
          <span className="max-w-full truncate rounded-full bg-neutral-800 px-3 py-1 text-sm text-neutral-400 tabular-nums sm:text-base">
            {previousOf(session.last.value, decimals)}
          </span>
        )}
      </div>
      {/* Held at the tallest bucket's height, so the row does not shrink when a long
          expression shrinks the type. Left-padded clear of the mode lever the way the
          pill above is of the clock — the two buttons share that column. */}
      <div className="flex h-15 w-full items-end justify-end pl-10">
        <button
          type="button"
          aria-label="display"
          onClick={onToggleExact}
          disabled={!isResult(session)}
          className={`max-w-full truncate text-right font-light text-white tabular-nums enabled:cursor-pointer ${sizeFor(shown)}`}
        >
          {shown}
        </button>
      </div>
      {/* Reserved whether or not it is filled, so a failure never moves the keypad. */}
      <div className="min-h-5">
        {failure.some && (
          <p role="alert" className="text-right text-sm text-amber-400">
            {failure.value.message}
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * A long expression shrinks to fit rather than being cut off, the way a calculator's
 * does. The buckets are what actually fits the row at the shell's full width, measured
 * rather than guessed: the row gives up its leftmost 40px to the clock and the mode
 * lever above it, and every threshold came down by the digit or two that cost.
 */
const sizeFor = (shown: string): string => {
  if (shown.length <= 8) return 'text-6xl'
  if (shown.length <= 10) return 'text-5xl'
  if (shown.length <= 13) return 'text-4xl'
  if (shown.length <= 16) return 'text-3xl'
  return 'text-2xl'
}

/**
 * The expression as it is being built — the committed left operand and its operator, then
 * the operand under them once there is one. `isOperand` is what stops `330 ×` reading
 * `330 × 330`: committing an operator freezes the display onto the very number it just
 * took as its left operand, and that number is already spelled to the left of the operator.
 * With nothing pending there is no expression, only whatever is showing.
 */
const displayOf = (session: Session, decimals: number, exact: boolean): string => {
  const showing = shownOf(session, decimals, exact)
  if (!session.pending.some) return showing
  const { left, operator } = session.pending.value
  const head = `${render(left, decimals, false)} ${OPERATOR_FACES[operator]}`
  return spells(session.display) ? `${head} ${showing}` : head
}

/**
 * An operand the expression should spell out. A literal deleted back to nothing is still
 * being typed, and is still an operand the fold would confirm with — but spelling its zero
 * would put back the very digit that was just deleted.
 */
const spells = (display: Showing): boolean =>
  isOperand(display) && !(display.showing === 'typing' && isBlank(display.entry))

/**
 * A literal still being typed is shown exactly as typed — a trailing point included,
 * because that is what the person put there. Anything else is a value the endpoint
 * answered with, rendered to the configured number of places (ADR 6) unless the exact
 * fraction has been asked for.
 */
const shownOf = (session: Session, decimals: number, exact: boolean): string => {
  if (session.display.showing === 'typing') return text(session.display.entry)
  if (session.display.showing === 'fresh') return render('0', decimals, exact)
  return render(session.display.value, decimals, exact)
}

const previousOf = (calculation: Calculation, decimals: number): string => {
  const { left, operator, right } = calculation
  return `${render(left, decimals, false)} ${OPERATOR_FACES[operator]} ${render(right, decimals, false)}`
}

/** Whether what is showing is a value in its own right, rather than an expression. */
const isResult = (session: Session): boolean =>
  !session.pending.some && session.display.showing === 'answered'

const render = (operand: string, decimals: number, exact: boolean): string => {
  const value = parseRational(operand)
  // Unreachable through the session, whose operands are all parseable — but showing
  // the raw string beats showing nothing if it ever is.
  if (!value.some) return operand
  return exact ? toExact(value.value) : toDecimal(value.value, decimals)
}
