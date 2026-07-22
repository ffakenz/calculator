import type { Key } from '../domain/key'
import { KEYPAD, type Tone } from './layout'

const TONES: Readonly<Record<Tone, string>> = {
  accent: 'bg-amber-500 text-white hover:bg-amber-400 active:bg-amber-300',
  muted: 'bg-neutral-500 text-white hover:bg-neutral-400 active:bg-neutral-300',
  plain: 'bg-neutral-700 text-white hover:bg-neutral-600 active:bg-neutral-500',
}

type Props = Readonly<{ onPress: (key: Key) => void; disabled: boolean }>

export const Keypad = ({ onPress, disabled }: Props) => (
  <div className="grid grid-cols-4 gap-2 sm:gap-3">
    {KEYPAD.flat().map((pad) => (
      <button
        key={pad.label}
        type="button"
        aria-label={pad.label}
        disabled={disabled}
        onClick={() => onPress(pad.key)}
        className={`aspect-square rounded-full text-2xl font-light transition-colors select-none sm:text-3xl disabled:opacity-60 ${TONES[pad.tone]}`}
      >
        <span aria-hidden>{pad.face}</span>
      </button>
    ))}
  </div>
)
