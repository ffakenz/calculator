import type { Key } from '../domain/key'
import type { Mode } from '../domain/mode'
import { keypadFor, type Columns, type Tone } from './layout'

const TONES: Readonly<Record<Tone, string>> = {
  accent: 'bg-amber-500 text-white hover:bg-amber-400 active:bg-amber-300',
  muted: 'bg-neutral-500 text-white hover:bg-neutral-400 active:bg-neutral-300',
  plain: 'bg-neutral-700 text-white hover:bg-neutral-600 active:bg-neutral-500',
}

// Spelled out rather than built, because the class names have to survive a scan of this
// source: a template literal would leave the grid with no columns at all in the build.
const GRID: Readonly<Record<Columns, string>> = {
  4: 'grid-cols-4',
  5: 'grid-cols-5',
}

/**
 * A key is square and centred in its cell, and takes its size from whichever side of that
 * cell is the tighter one: four columns leave a cell wider than it is tall, five leave it
 * narrower. Sizing off the cell rather than off the column is what keeps the pad — and so
 * the whole calculator — the same height in every mode; only the keys inside it resize.
 */
const KEY: Readonly<Record<Columns, string>> = {
  4: 'h-full',
  5: 'w-full',
}

type Props = Readonly<{ mode: Mode; onPress: (key: Key) => void; disabled: boolean }>

export const Keypad = ({ mode, onPress, disabled }: Props) => {
  const { columns, pads } = keypadFor(mode)
  return (
    // Five rows in a box whose height follows the width, so the pad is the same size
    // whatever the mode puts in it.
    <div className={`grid aspect-[4/5] grid-rows-5 gap-2 sm:gap-3 ${GRID[columns]}`}>
      {pads.map((pad) => (
        <button
          key={pad.label}
          type="button"
          aria-label={pad.label}
          // Clear is never disabled: the fold answers it in any state, and it is the
          // only way back from a request that does not come back.
          disabled={disabled && pad.key.press !== 'clear'}
          onClick={() => onPress(pad.key)}
          className={`aspect-square place-self-center rounded-full text-2xl font-light transition-colors select-none sm:text-3xl disabled:opacity-60 ${KEY[columns]} ${TONES[pad.tone]}`}
        >
          <span aria-hidden>{pad.face}</span>
        </button>
      ))}
    </div>
  )
}
