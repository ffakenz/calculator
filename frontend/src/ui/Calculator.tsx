import { useCallback, useEffect, useReducer, useRef, useState } from 'react'

import { applyOutcome, initial, NOTHING, reduce, type Step } from '../domain/session'
import { afterKey, afterOutcome, empty, type History as Tape } from '../domain/history'
import type { Key } from '../domain/key'
import { admitsKey, blocking, initial as basic, type Mode } from '../domain/mode'
import { none, some, type Option } from '../domain/option'
import type { Outcome } from '../domain/outcome'
import type { Calculator as Port } from '../api/calculator'
import { Display } from './Display'
import { History } from './History'
import { fromKeystroke } from './keyboard'
import { Keypad } from './Keypad'
import { ModePanel, type Blocked } from './ModePanel'

type Action = { readonly key: Key } | { readonly outcome: Outcome }

/**
 * Which overlay is over the calculator. A union rather than two flags, so "history and
 * mode both open" is unrepresentable instead of merely avoided (ADR 13).
 */
type Panel = 'none' | 'history' | 'mode'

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
  const [panel, setPanel] = useState<Panel>('none')
  const [mode, setMode] = useState<Mode>(basic)
  const [asking, setAsking] = useState<Option<Blocked>>(none)
  const sectionRef = useRef<HTMLElement>(null)
  const clockRef = useRef<HTMLButtonElement>(null)
  const leverRef = useRef<HTMLButtonElement>(null)
  const previous = useRef<Panel>('none')

  // Opening a panel hands focus to its close button; closing one hands focus back to the
  // button that opened it, which is why the panel that was showing has to be remembered
  // rather than inferred. It starts as `none`, so nothing fires on mount.
  useEffect(() => {
    const closed = previous.current
    previous.current = panel
    if (panel !== 'none') {
      sectionRef.current?.querySelector<HTMLButtonElement>(`[aria-label="close ${panel}"]`)?.focus()
      return
    }
    if (closed === 'history') clockRef.current?.focus()
    if (closed === 'mode') leverRef.current?.focus()
  }, [panel])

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

  // A question the lever asked is about the session that was showing when it was asked,
  // so it cannot outlive the panel: reopening onto a stale one would offer to clear work
  // it was never about.
  const close = useCallback(() => {
    setPanel('none')
    setAsking(none)
  }, [])

  // The keyboard is a second keypad, reaching the same alphabet. Anything it claims is
  // the calculator's, so the browser does not also act on it — Enter and `/` especially.
  // A panel takes the keyboard while it is open: Escape dismisses it, and nothing else
  // reaches the calculator underneath. A question the lever asked is dismissed first —
  // it is the thing on top, and the thing that asked.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (panel !== 'none') {
        if (event.key !== 'Escape') return
        event.preventDefault()
        if (asking.some) setAsking(none)
        else close()
        return
      }
      const key = fromKeystroke(event)
      // The keyboard is a second keypad, so the mode gates it exactly as it gates the
      // first one: a keystroke this mode draws no button for is not the calculator's,
      // and is left to the browser rather than folded in behind the pad's back.
      if (!key.some || !admitsKey(mode, key.value)) return
      event.preventDefault()
      press(key.value)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [press, panel, asking, mode, close])

  // Widening keeps the session, and so does narrowing while nothing on screen needs a key
  // the narrower mode has dropped. Otherwise the lever asks rather than deciding (ADR 13).
  const choose = useCallback(
    (next: Mode) => {
      const blocked = blocking(next, session)
      if (blocked.length === 0) {
        setMode(next)
        // A switch that went through has nothing left to say, so the panel gets out of
        // the way and shows the keypad it just chose.
        close()
        return
      }
      setAsking(some({ mode: next, operators: blocked }))
    },
    [session, close],
  )

  // Clearing goes through the ordinary clear key, so the session returns to `initial` down
  // the path AC already takes and the tape marks itself (ADR 13).
  const clearAndSwitch = useCallback(
    (next: Mode) => {
      dispatch({ key: { press: 'clear' } })
      setMode(next)
      close()
    },
    [close],
  )

  return (
    <section
      ref={sectionRef}
      aria-label="calculator"
      className="relative w-full max-w-sm overflow-hidden rounded-4xl bg-neutral-900 p-3 shadow-2xl shadow-black/50 ring-1 ring-white/10 sm:p-4"
    >
      <div inert={panel !== 'none'}>
        <button
          ref={clockRef}
          type="button"
          aria-label="history"
          onClick={() => setPanel((open) => (open === 'history' ? 'none' : 'history'))}
          className="absolute top-3 left-3 inline-flex cursor-pointer items-center justify-center rounded-full p-3 text-neutral-400 hover:bg-neutral-800 hover:text-white sm:top-4 sm:left-4"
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
        {/* Directly under the clock, in the column the display already keeps clear. */}
        <button
          ref={leverRef}
          type="button"
          aria-label="mode"
          onClick={() => setPanel((open) => (open === 'mode' ? 'none' : 'mode'))}
          className="absolute top-15 left-3 inline-flex cursor-pointer items-center justify-center rounded-full p-3 text-neutral-400 hover:bg-neutral-800 hover:text-white sm:top-16 sm:left-4"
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
            <line x1="5" y1="8" x2="19" y2="8" />
            <circle cx="9" cy="8" r="2.5" />
            <line x1="5" y1="16" x2="19" y2="16" />
            <circle cx="15" cy="16" r="2.5" />
          </svg>
        </button>
        <Display
          session={session}
          decimals={decimals}
          exact={exact}
          onToggleExact={() => setExact((shown) => !shown)}
        />
        <Keypad mode={mode} onPress={press} disabled={session.status.status === 'awaiting'} />
      </div>
      <History
        history={history}
        decimals={decimals}
        open={panel === 'history'}
        onClose={close}
      />
      <ModePanel
        mode={mode}
        asking={asking}
        open={panel === 'mode'}
        onChoose={choose}
        onConfirm={clearAndSwitch}
        onCancel={() => setAsking(none)}
        onClose={close}
      />
    </section>
  )
}
