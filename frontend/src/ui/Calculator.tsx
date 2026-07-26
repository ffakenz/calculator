import { useCallback, useEffect, useReducer, useRef, useState } from 'react'

import { applyOutcome, initial, NOTHING, reduce, type Step } from '../domain/session'
import { afterKey, afterOutcome, empty, type History as Tape } from '../domain/history'
import type { Key } from '../domain/key'
import type { Outcome } from '../domain/outcome'
import type { Calculator as Port } from '../api/calculator'
import { Display } from './Display'
import { History } from './History'
import { fromKeystroke } from './keyboard'
import { Keypad } from './Keypad'

type Action = { readonly key: Key } | { readonly outcome: Outcome }

type State = Step & { readonly history: Tape }

/**
 * The whole of the calculator's behaviour is the domain fold; the only things this adds
 * are folding an answer back in when one arrives, and keeping the tape beside the session
 * so that AC can clear one without clearing the other.
 */
const step = (state: State, action: Action): State => {
  if (!('key' in action)) {
    if (state.session.status.status !== 'awaiting') return state
    return {
      session: applyOutcome(state.session, action.outcome),
      command: NOTHING,
      history: afterOutcome(state.history, state.session.status.awaiting, action.outcome),
    }
  }

  const next = reduce(state.session, action.key)
  const history = afterKey(state.history, state.session, next.session)
  // A key the fold ignored has to leave the state alone entirely, command included.
  // The edge watches the command and abandons what it was running when it changes, so
  // letting an ignored key swap `evaluate` for `none` would drop the answer in flight.
  // `history` is checked too: it only tracks `session` today because `afterKey` marks
  // solely on a session transition, and that is `afterKey`'s implementation, not a promise.
  if (next.session === state.session && next.command.run === 'none' && history === state.history) {
    return state
  }
  return { ...next, history }
}

type Props = Readonly<{ calculate: Port; decimals: number }>

export const Calculator = ({ calculate, decimals }: Props) => {
  const [{ session, command, history }, dispatch] = useReducer(step, {
    session: initial,
    command: { run: 'none' },
    history: empty,
  })
  const [exact, setExact] = useState(false)
  const [showing, setShowing] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
  const clockRef = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)

  // Opening the panel hands focus to its close button; closing it hands focus back to
  // the clock. `opened` keeps the second half from firing on mount, before anything has
  // opened and there is no focus to hand back.
  useEffect(() => {
    if (showing) {
      opened.current = true
      sectionRef.current?.querySelector<HTMLButtonElement>('[aria-label="close history"]')?.focus()
    } else if (opened.current) {
      clockRef.current?.focus()
    }
  }, [showing])

  // The fold describes the calculation; running it is the one effect in the app.
  useEffect(() => {
    if (command.run !== 'evaluate') return
    let live = true
    void calculate(command.calculation).then((outcome) => {
      if (live) dispatch({ outcome })
    })
    return () => {
      live = false
    }
  }, [command, calculate])

  const press = useCallback((key: Key) => {
    setExact(false)
    dispatch({ key })
  }, [])

  // The keyboard is a second keypad, reaching the same alphabet. Anything it claims is
  // the calculator's, so the browser does not also act on it — Enter and `/` especially.
  // The panel takes the keyboard while it is open: Escape dismisses it, and nothing else
  // reaches the calculator underneath.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (showing) {
        if (event.key !== 'Escape') return
        event.preventDefault()
        setShowing(false)
        return
      }
      const key = fromKeystroke(event)
      if (!key.some) return
      event.preventDefault()
      press(key.value)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [press, showing])

  return (
    <section
      ref={sectionRef}
      aria-label="calculator"
      className="relative w-full max-w-sm overflow-hidden rounded-4xl bg-neutral-900 p-3 shadow-2xl shadow-black/50 ring-1 ring-white/10 sm:p-4"
    >
      <div inert={showing}>
        <button
          ref={clockRef}
          type="button"
          aria-label="history"
          onClick={() => setShowing((open) => !open)}
          className="absolute top-3 left-3 inline-flex cursor-pointer items-center justify-center rounded-full p-2.5 text-neutral-400 hover:bg-neutral-800 hover:text-white sm:top-4 sm:left-4"
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-5"
          >
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15 14" />
          </svg>
        </button>
        <Display
          session={session}
          decimals={decimals}
          exact={exact}
          onToggleExact={() => setExact((shown) => !shown)}
        />
        <Keypad onPress={press} disabled={session.status.status === 'awaiting'} />
      </div>
      <History
        history={history}
        decimals={decimals}
        open={showing}
        onClose={() => setShowing(false)}
      />
    </section>
  )
}
