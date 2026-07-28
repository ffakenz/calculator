import type { Operator } from '../domain/key'
import { arrived, MODES, type Mode } from '../domain/mode'
import type { Option } from '../domain/option'
import { OPERATOR_FACES } from './layout'

/** A switch the session stands in the way of, and the operators doing the standing. */
export type Blocked = Readonly<{ mode: Mode; operators: readonly Operator[] }>

const NAMES: Readonly<Record<Mode, string>> = {
  basic: 'Basic',
  extended: 'Extended',
  scientific: 'Scientific',
}

const HINTS: Readonly<Record<Mode, string>> = {
  basic: '+ − × ÷',
  extended: 'powers and roots',
  scientific: 'parentheses — not yet',
}

// One stop per mode, a row apart. Spelled out rather than computed so the class names
// survive a scan of this source, the same reason the keypad's columns are.
const STOPS: Readonly<Record<Mode, string>> = {
  basic: 'translate-y-0',
  extended: 'translate-y-14',
  scientific: 'translate-y-28',
}

type Props = Readonly<{
  mode: Mode
  asking: Option<Blocked>
  open: boolean
  onChoose: (mode: Mode) => void
  onConfirm: (mode: Mode) => void
  onCancel: () => void
  onClose: () => void
}>

export const ModePanel = ({ mode, asking, open, onChoose, onConfirm, onCancel, onClose }: Props) => {
  // The lever shows where it is being pulled to while the question is open, so cancelling
  // is what springs it back — the travel is the question being asked.
  const pulled = asking.some ? asking.value.mode : mode

  // Mounted while closed so the slide has something to animate on the way out, inert and
  // aria-hidden so nothing reaches it meanwhile — the same pairing the history panel uses,
  // and for the same reason neither attribute subsumes the other.
  return (
    <div
      role="dialog"
      aria-label="mode"
      aria-modal="true"
      inert={!open}
      aria-hidden={!open}
      className={`absolute inset-0 z-10 flex flex-col rounded-4xl bg-neutral-950/95 p-4 backdrop-blur transition-[translate,opacity] duration-[250ms] motion-reduce:transition-none ${open ? 'translate-x-0 opacity-100 ease-out' : '-translate-x-full opacity-0 ease-in'}`}
    >
      <div className="flex items-center justify-between pb-3">
        <h2 className="text-base font-semibold text-white">Mode</h2>
        <button
          type="button"
          aria-label="close mode"
          onClick={onClose}
          className="cursor-pointer rounded-full px-2 text-xl text-neutral-400 hover:text-white"
        >
          <span aria-hidden>&times;</span>
        </button>
      </div>

      <div role="radiogroup" aria-label="calculator mode" className="relative flex flex-col">
        {/* The rail the lever runs in, and the thumb that slides between its stops. */}
        <div aria-hidden className="absolute top-0 left-0 h-full w-11 rounded-full bg-neutral-900">
          <div
            className={`absolute inset-x-1 top-1 h-12 rounded-full bg-amber-500 transition-[translate] duration-[250ms] ease-out motion-reduce:transition-none ${STOPS[pulled]}`}
          />
        </div>
        {MODES.map((option) => {
          const here = pulled === option
          const ready = arrived(option)
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-label={option}
              aria-checked={mode === option}
              aria-disabled={!ready}
              onClick={() => (ready ? onChoose(option) : undefined)}
              className={`relative flex h-14 items-center rounded-full pl-14 text-left ${ready ? 'cursor-pointer' : 'cursor-not-allowed'}`}
            >
              <span
                aria-hidden
                className={`absolute top-0 left-0 grid h-14 w-11 place-items-center ${here ? 'text-white' : 'text-neutral-500'}`}
              >
                <Notch mode={option} />
              </span>
              <span className="flex flex-col">
                <span className={`text-sm font-medium ${ready ? 'text-white' : 'text-neutral-500'}`}>
                  {NAMES[option]}
                </span>
                <span className="text-xs text-neutral-500">{HINTS[option]}</span>
              </span>
            </button>
          )
        })}
      </div>

      {asking.some && (
        <div className="mt-5 rounded-lg border border-neutral-700 p-3">
          <p role="alert" className="text-sm text-neutral-300">
            {NAMES[asking.value.mode]} has no {faces(asking.value.operators)} key. Switching clears the
            calculation on screen.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="cursor-pointer rounded-full px-3 py-2 text-sm text-neutral-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm(asking.value.mode)}
              className="cursor-pointer rounded-full bg-amber-500 px-3 py-2 text-sm text-white hover:bg-amber-400"
            >
              Clear and switch
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** The same face the display and the tape spell an operator with, never a second name. */
const faces = (operators: readonly Operator[]): string =>
  [...new Set(operators.map((operator) => OPERATOR_FACES[operator]))].join(' ')

/**
 * The mark on the rail at each stop: one bar for basic, two for extended, three for
 * scientific — the alphabet growing, drawn rather than written.
 */
const Notch = ({ mode }: { mode: Mode }) => (
  <svg
    aria-hidden
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    className="size-5"
  >
    <line x1="7" y1="9" x2="17" y2="9" />
    {mode !== 'basic' && <line x1="7" y1="13" x2="17" y2="13" />}
    {mode === 'scientific' && <line x1="7" y1="17" x2="17" y2="17" />}
  </svg>
)
