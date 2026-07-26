import { useLayoutEffect, useRef } from 'react'

import type { Entry, History as Tape } from '../domain/history'
import { parseRational, toDecimal } from '../domain/rational'
import { OPERATOR_FACES } from './layout'

type Props = Readonly<{ history: Tape; decimals: number; open: boolean; onClose: () => void }>

export const History = ({ history, decimals, open, onClose }: Props) => {
  const tapeRef = useRef<HTMLOListElement>(null)

  // Opening the panel — or the tape growing while it stays open — should show the
  // newest entry, not strand the view wherever it last scrolled to. useLayoutEffect,
  // not useEffect, so the scroll lands before the opening frame paints rather than a
  // frame after it.
  useLayoutEffect(() => {
    if (!open) return
    const tape = tapeRef.current
    if (tape === null) return
    tape.scrollTop = tape.scrollHeight
  }, [open, history])

  // Stays mounted while closed so the slide has something to animate on the way out.
  // aria-hidden takes it out of the accessibility tree — a closed dialog has no business
  // there — and inert takes it out of tab order and pointer reach. Neither subsumes the
  // other: inert's own promise to hide from assistive technology besides is honoured
  // unevenly across browser and AT pairings even where inert itself is supported.
  return (
    <div
      role="dialog"
      aria-label="history"
      aria-modal="true"
      inert={!open}
      aria-hidden={!open}
      className={`absolute inset-0 z-10 flex flex-col rounded-4xl bg-neutral-950/95 p-4 backdrop-blur transition-[translate,opacity] duration-[250ms] motion-reduce:transition-none ${open ? 'translate-x-0 opacity-100 ease-out' : '-translate-x-full opacity-0 ease-in'}`}
    >
      <div className="flex items-center justify-between pb-3">
        <h2 className="text-base font-semibold text-white">History</h2>
        <button
          type="button"
          aria-label="close history"
          onClick={onClose}
          className="cursor-pointer rounded-full px-2 text-xl text-neutral-400 hover:text-white"
        >
          <span aria-hidden>&times;</span>
        </button>
      </div>
      {history.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-500">Nothing calculated yet.</p>
      ) : (
        <ol ref={tapeRef} className="flex flex-1 flex-col gap-1 overflow-y-auto pr-1">
          {history.map((entry, index) => (
            <li key={index}>{line(entry, decimals)}</li>
          ))}
        </ol>
      )}
    </div>
  )
}

const line = (entry: Entry, decimals: number) => {
  switch (entry.entry) {
    case 'mark':
      return (
        <div role="separator" aria-label="cleared" className="flex items-center gap-2 py-2">
          <span className="flex-1 border-t border-dashed border-neutral-700" />
          <span className="text-[10px] tracking-widest text-neutral-600 uppercase">cleared</span>
          <span className="flex-1 border-t border-dashed border-neutral-700" />
        </div>
      )
    case 'calculation':
      return (
        <div className="rounded-lg px-2 py-1.5 text-right">
          <p className="max-w-full truncate text-xs text-neutral-500 tabular-nums">{expression(entry, decimals)}</p>
          <p className="max-w-full truncate text-lg text-white tabular-nums">{render(entry.result, decimals)}</p>
        </div>
      )
    case 'failure':
      return (
        <div className="rounded-lg px-2 py-1.5 text-right">
          <p className="max-w-full truncate text-xs text-neutral-500 tabular-nums">{expression(entry, decimals)}</p>
          <p className="text-sm text-amber-400">{entry.error.message}</p>
        </div>
      )
  }
}

const expression = (
  entry: Extract<Entry, { entry: 'calculation' | 'failure' }>,
  decimals: number,
): string => {
  const { left, operator, right } = entry.calculation
  return `${render(left, decimals)} ${OPERATOR_FACES[operator]} ${render(right, decimals)}`
}

const render = (operand: string, decimals: number): string => {
  const value = parseRational(operand)
  if (!value.some) return operand
  return toDecimal(value.value, decimals)
}
