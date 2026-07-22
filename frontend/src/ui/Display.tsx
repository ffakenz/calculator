import { text } from '../domain/entry'
import { none, some, type Option } from '../domain/option'
import type { Failure } from '../domain/outcome'
import { parseRational, toDecimal, toExact } from '../domain/rational'
import type { Session } from '../domain/session'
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
  const value = valueOf(session, decimals, exact)

  return (
    <div className="flex flex-col items-end gap-1 px-2 pt-4 pb-5">
      <p
        aria-label="expression"
        className="min-h-7 w-full truncate text-right text-lg text-neutral-400 tabular-nums sm:text-xl"
      >
        {expressionOf(session, decimals)}
      </p>
      <button
        type="button"
        aria-label="value"
        onClick={onToggleExact}
        className={`w-full cursor-pointer truncate text-right font-light text-white tabular-nums ${sizeFor(value)}`}
      >
        {value}
      </button>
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

/** A long value shrinks to fit rather than being cut off, the way a calculator's does. */
const sizeFor = (value: string): string => {
  if (value.length <= 9) return 'text-6xl'
  if (value.length <= 12) return 'text-5xl'
  if (value.length <= 17) return 'text-4xl'
  return 'text-3xl'
}

/**
 * A literal still being typed is shown exactly as typed — a trailing point included,
 * because that is what the person put there. Anything else is a value the endpoint
 * answered with, rendered to the configured number of places (ADR 6) unless the exact
 * fraction has been asked for.
 */
const valueOf = (session: Session, decimals: number, exact: boolean): string => {
  if (session.display.showing === 'typing') return text(session.display.entry)
  const value = session.display.showing === 'fresh' ? '0' : session.display.value
  return render(value, decimals, exact)
}

const expressionOf = (session: Session, decimals: number): string => {
  if (session.pending.some) {
    const { left, operator } = session.pending.value
    const right = session.display.showing === 'typing' ? ` ${text(session.display.entry)}` : ''
    return `${render(left, decimals, false)} ${OPERATOR_FACES[operator]}${right}`
  }
  // The settled expression stays up until a new number is started under it.
  if (session.repeat.some && (session.display.showing === 'held' || session.display.showing === 'answered')) {
    const { left, operator, right } = session.repeat.value
    return `${render(left, decimals, false)} ${OPERATOR_FACES[operator]} ${render(right, decimals, false)} =`
  }
  return ''
}

const render = (operand: string, decimals: number, exact: boolean): string => {
  const value = parseRational(operand)
  // Unreachable through the session, whose operands are all parseable — but showing
  // the raw string beats showing nothing if it ever is.
  if (!value.some) return operand
  return exact ? toExact(value.value) : toDecimal(value.value, decimals)
}
