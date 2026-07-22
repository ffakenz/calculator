import { useEffect, useReducer, useState } from 'react'

import { applyOutcome, initial, reduce, type Step } from '../domain/session'
import type { Key } from '../domain/key'
import type { Outcome } from '../domain/outcome'
import type { Calculator as Port } from '../api/calculator'
import { Display } from './Display'
import { Keypad } from './Keypad'

type Action = { readonly key: Key } | { readonly outcome: Outcome }

/**
 * The whole of the calculator's behaviour is the domain fold; the only thing this
 * adds is folding an answer back in when one arrives.
 */
const step = (state: Step, action: Action): Step =>
  'key' in action
    ? reduce(state.session, action.key)
    : { session: applyOutcome(state.session, action.outcome), command: { run: 'none' } }

type Props = Readonly<{ calculate: Port; decimals: number }>

export const Calculator = ({ calculate, decimals }: Props) => {
  const [{ session, command }, dispatch] = useReducer(step, { session: initial, command: { run: 'none' } })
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

  const press = (key: Key) => {
    setExact(false)
    dispatch({ key })
  }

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
