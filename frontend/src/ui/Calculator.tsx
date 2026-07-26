import { useCallback, useEffect, useReducer, useState } from 'react'

import { applyOutcome, initial, NOTHING, reduce, type Step } from '../domain/session'
import { afterKey, afterOutcome, empty, type History as Tape } from '../domain/history'
import type { Key } from '../domain/key'
import type { Outcome } from '../domain/outcome'
import type { Calculator as Port } from '../api/calculator'
import { Display } from './Display'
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
  if (next.session === state.session && next.command.run === 'none' && history === state.history) {
    return state
  }
  return { ...next, history }
}

type Props = Readonly<{ calculate: Port; decimals: number }>

export const Calculator = ({ calculate, decimals }: Props) => {
  const [{ session, command }, dispatch] = useReducer(step, {
    session: initial,
    command: { run: 'none' },
    history: empty,
  })
  const [exact, setExact] = useState(false)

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
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = fromKeystroke(event)
      if (!key.some) return
      event.preventDefault()
      press(key.value)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [press])

  return (
    <section
      aria-label="calculator"
      className="w-full max-w-sm rounded-4xl bg-neutral-900 p-3 shadow-2xl shadow-black/50 ring-1 ring-white/10 sm:p-4"
    >
      <Display
        session={session}
        decimals={decimals}
        exact={exact}
        onToggleExact={() => setExact((shown) => !shown)}
      />
      <Keypad onPress={press} disabled={session.status.status === 'awaiting'} />
    </section>
  )
}
