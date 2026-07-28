import { describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import fc from 'fast-check'

import { Calculator } from './Calculator'
import type { Calculator as Port } from '../api/calculator'
import type { Failure, Outcome } from '../domain/outcome'

/**
 * What the screen does — the happy path, the error paths, and the keyboard — driven
 * through the real components against a fake at the port. What a calculation *computes*
 * is the session's concern (`session.test.ts`) and the service's (the integration suite);
 * what the keys *edit* is the entry buffer's (`entry.test.ts`). Here the port's answer is
 * given, and the only claim is that the display shows the right thing.
 */
const answering = (result: string): Port => () => Promise.resolve({ ok: true, result })

const failing = (error: Failure): Port => () => Promise.resolve({ ok: false, error })

/**
 * Every key, paired with a keystroke that should reach it — the aliases included, so
 * `x` and `*` both stand for the multiply button and each has to behave like it.
 */
const PAIRED: readonly (readonly [label: string, stroke: string])[] = [
  ['7', '7'],
  ['2', '2'],
  ['0', '0'],
  ['.', '.'],
  ['.', ','],
  ['add', '+'],
  ['subtract', '-'],
  ['multiply', '*'],
  ['multiply', 'x'],
  ['divide', '/'],
  ['equals', '='],
  ['equals', '{Enter}'],
  ['percent', '%'],
  ['negate', 'n'],
  ['backspace', '{Backspace}'],
  ['backspace', '{Delete}'],
  ['clear', 'c'],
  ['clear', '{Escape}'],
]

/** The same pairing for the keys only the extended pad draws. */
const PAIRED_EXTENDED: readonly (readonly [label: string, stroke: string])[] = [
  ['power', '^'],
  ['square root', 'r'],
]

const calculator = (port: Port = answering('42')) => {
  const user = userEvent.setup()
  const { unmount } = render(<Calculator calculate={port} decimals={12} />)
  return {
    unmount,
    press: async (...labels: readonly string[]) => {
      for (const label of labels) await user.click(screen.getByRole('button', { name: label }))
    },
    type: async (...keystrokes: readonly string[]) => {
      for (const keystroke of keystrokes) await user.keyboard(keystroke)
    },
    choose: async (mode: string) => {
      await user.click(screen.getByRole('button', { name: 'mode' }))
      await user.click(screen.getByRole('radio', { name: mode }))
    },
    display: () => screen.getByLabelText('display').textContent,
    previous: () => screen.getByLabelText('previous').textContent,
  }
}

/** Switched into extended — a switch that goes through closes the panel behind it. */
const extended = async (pad: ReturnType<typeof calculator>) => {
  await pad.choose('extended')
}

/**
 * One calculator, driven to a standstill, so two ways of driving it can be compared.
 *
 * It unmounts *its own* tree rather than calling Testing Library's `cleanup`, which
 * unmounts everything currently rendered — including a calculator belonging to whatever
 * test is running now. That distinction only shows up when something goes wrong: a run
 * that times out is abandoned but not cancelled, and the teardown it reaches later would
 * pull the DOM out from under an unrelated test. The `finally` is the other half of the
 * same guarantee, so a failing run still takes its own calculator with it.
 */
const drive = async (run: (pad: ReturnType<typeof calculator>) => Promise<void>) => {
  const pad = calculator()
  try {
    await run(pad)
    return pad.display()
  } finally {
    pad.unmount()
  }
}

/**
 * The parity tests below each drive two whole calculators per case through real pointer
 * and keyboard events, so they cost seconds rather than milliseconds — several times that
 * under coverage instrumentation on a loaded runner. They get a timeout that reflects what
 * they actually are, rather than borrowing a five-second default chosen for tests that
 * press one key: at that default they were passing locally and failing in CI on the same
 * commit, and a timeout there strands an async property that goes on driving the *next*
 * test's calculator.
 */
const SLOW = 30_000

describe('the calculator display', () => {
  // The service sends an exact rational; the display's job is to render it — a truncated
  // decimal by default (ADR 6), the exact fraction one tap away. The answer is given, so
  // this is about the rendering, not the arithmetic.
  it('renders a returned result as a decimal, the exact fraction one tap away', async () => {
    const it = calculator(answering('1/3'))
    await it.press('1', 'divide', '3', 'equals')
    expect(it.display()).toBe('0.333333333333…')

    await it.press('display')
    expect(it.display()).toBe('1/3')
  })

  // The expression builds up in the main display as it is typed; the pill above holds
  // only what has already been computed, and never an equals sign.
  it('builds the expression in the display and lifts it to the pill on submit', async () => {
    const it = calculator(answering('382.8'))
    await it.press('3', '3', '0')
    expect(it.display()).toBe('330')
    expect(it.previous()).toBe('')

    await it.press('multiply')
    expect(it.display()).toBe('330 ×')

    await it.press('1', '.', '1', '6')
    expect(it.display()).toBe('330 × 1.16')
    expect(it.previous()).toBe('')

    await it.press('equals')
    expect(it.display()).toBe('382.8')
    expect(it.previous()).toBe('330 × 1.16')
  })

  it('keeps the previous calculation in the pill while the next one is built', async () => {
    const it = calculator(answering('382.8'))
    await it.press('3', '3', '0', 'multiply', '1', '.', '1', '6', 'equals')
    await it.press('add', '5')

    expect(it.display()).toBe('382.8 + 5')
    expect(it.previous()).toBe('330 × 1.16')
  })

  it('shows a percent as the operand it substitutes, without recording it', async () => {
    const it = calculator(answering('0.1'))
    await it.press('2', '0', '0', 'multiply', '1', '0', 'percent')

    expect(it.display()).toBe('200 × 0.1')
    expect(it.previous()).toBe('')
  })

  // A literal deleted back to nothing is still being typed, and is still an operand the
  // fold would confirm with. The expression must not spell it: showing its zero would put
  // back the digit that was just deleted.
  it('stops spelling the operand once it has been deleted away', async () => {
    const it = calculator()
    await it.press('2', 'add', '2')
    expect(it.display()).toBe('2 + 2')

    await it.press('backspace')
    expect(it.display()).toBe('2 +')
  })

  // Committing an operator freezes the literal under it; deleting that operator has to
  // hand the same literal back still editable, or the digits typed before it are lost.
  it('hands the literal back editable when its operator is deleted', async () => {
    const it = calculator()
    await it.press('2', 'add', 'backspace')
    expect(it.display()).toBe('2')

    await it.press('.', '5')
    expect(it.display()).toBe('2.5')
  })

  // The same delete over a computed left operand must not hand back the literal that
  // produced it — 8 is what is showing, and a result is not editable.
  it('hands back the answer, not the typed operand, when the left was computed', async () => {
    const it = calculator(answering('8'))
    await it.press('5', 'add', '3', 'multiply')
    expect(it.display()).toBe('8 ×')

    await it.press('backspace')
    expect(it.display()).toBe('8')

    await it.press('.')
    expect(it.display()).toBe('0.')
  })

  it('reports a failure and recovers on clear', async () => {
    const it = calculator(failing({ code: 'DIVISION_BY_ZERO', message: 'division by zero' }))
    await it.press('1', 'divide', '0', 'equals')
    expect(screen.getByRole('alert').textContent).toMatch(/division by zero/i)

    await it.press('clear')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(it.display()).toBe('0')
  })

  it('reports a backend it cannot reach', async () => {
    const it = calculator(
      failing({ code: 'UNREACHABLE', message: 'the calculator service could not be reached' }),
    )
    await it.press('1', 'add', '2', 'equals')
    expect(screen.getByRole('alert').textContent).toMatch(/could not be reached/i)
  })

  it('does not lose an answer in flight to a key pressed while it waits', async () => {
    const answers: ((outcome: Outcome) => void)[] = []
    const deferred: Port = () => new Promise((resolve) => answers.push(resolve))
    const it = calculator(deferred)

    await it.press('1', 'add', '2', 'equals')
    await it.type('9')
    await it.press('5')

    const answer = answers[0]
    expect(answer).toBeDefined()
    if (answer === undefined) return
    await act(async () => {
      answer({ ok: true, result: '3' })
    })
    expect(it.display()).toBe('3')
  })

  it('can always be cleared, even from a request that never comes back', async () => {
    let hung = false
    const hangsOnce: Port = (calculation) => {
      if (hung) return answering('42')(calculation)
      hung = true
      return new Promise(() => {})
    }
    const it = calculator(hangsOnce)
    await it.press('1', 'add', '2', 'equals')

    await it.press('clear')
    expect(it.display()).toBe('0')

    await it.press('7', 'add', '1', 'equals')
    expect(it.display()).toBe('42')
  })

  // Rather than restate the alias table, put the two keypads side by side: whatever a
  // keystroke is supposed to mean, it has to leave the calculator where the button of
  // that name would, however the keys are strung together.
  it('is the same calculator through the keyboard as through the keys', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.constantFrom(...PAIRED), { minLength: 1, maxLength: 10 }), async (steps) => {
        const clicked = await drive((pad) => pad.press(...steps.map(([label]) => label)))
        const typed = await drive((pad) => pad.type(...steps.map(([, stroke]) => stroke)))
        expect(typed).toBe(clicked)
      }),
      { numRuns: 25 },
    )
  }, SLOW)

  // The property above draws randomly, so on its own an alias is only probably exercised —
  // `/` was the one that kept slipping through. This walks the table so every one lands.
  it('understands every keystroke its keypad draws a button for', async () => {
    for (const [label, stroke] of PAIRED) {
      const clicked = await drive((pad) => pad.press(label))
      const typed = await drive((pad) => pad.type(stroke))
      expect(typed, `${stroke} should reach the ${label} key`).toBe(clicked)
    }
  }, SLOW)

  it('understands every keystroke the extended keypad draws a button for', async () => {
    for (const [label, stroke] of PAIRED_EXTENDED) {
      const clicked = await drive(async (pad) => {
        await extended(pad)
        await pad.press('5', label)
      })
      const typed = await drive(async (pad) => {
        await extended(pad)
        await pad.press('5')
        await pad.type(stroke)
      })
      expect(typed, `${stroke} should reach the ${label} key`).toBe(clicked)
    }
  }, SLOW)

  it('leaves keystrokes that are not its own to the browser', async () => {
    const it = calculator()
    await it.press('5')

    // A modifier means the keystroke belongs to the browser: c clears, ⌘C copies.
    await it.type('{Control>}c{/Control}', '{Meta>}c{/Meta}', '{Alt>}5{/Alt}')
    expect(it.display()).toBe('5')

    await it.type('q', 'A', '!', '{Tab}', '{ArrowLeft}')
    expect(it.display()).toBe('5')
  })

  it('keeps a tape of what was composed, oldest first, and survives a clear', async () => {
    const it = calculator(answering('3'))
    await it.press('1', 'add', '2', 'equals')
    await it.press('clear')
    await it.press('9', 'multiply', '4', 'equals')

    await it.press('history')
    const tape = screen.getByRole('dialog', { name: 'history' })
    const content = tape.textContent ?? ''
    expect(content).toContain('1 + 2')
    expect(content).toContain('9 × 4')
    expect(screen.getByLabelText('cleared')).toBeInTheDocument()
    // Oldest first: the calculation composed before the clear has to render before
    // the one composed after it, not just appear somewhere in the panel.
    expect(content.indexOf('1 + 2')).toBeLessThan(content.indexOf('9 × 4'))
  })

  it('leaves the percent it issues on the user’s behalf off the tape', async () => {
    const it = calculator(answering('0.1'))
    await it.press('2', '0', '0', 'multiply', '1', '0', 'percent')

    await it.press('history')
    const tape = screen.getByRole('dialog', { name: 'history' })
    expect(tape.textContent).not.toContain('÷ 100')
  })

  it('shows a failure on the tape beside what caused it', async () => {
    const it = calculator(failing({ code: 'DIVISION_BY_ZERO', message: 'division by zero' }))
    await it.press('1', 'divide', '0', 'equals')

    await it.press('history')
    const tape = screen.getByRole('dialog', { name: 'history' })
    expect(tape.textContent).toContain('1 ÷ 0')
    expect(tape.textContent).toMatch(/division by zero/i)
  })

  it('moves focus into the panel on open, and back to the clock on close', async () => {
    const it = calculator()
    await it.press('history')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'close history' }))

    await it.press('close history')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'history' }))
  })

  it('closes the history on Escape instead of clearing behind it', async () => {
    const it = calculator(answering('3'))
    await it.press('1', 'add', '2', 'equals')
    await it.press('history')

    await it.type('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'history' })).toBeNull()
    // aria-hidden takes the panel out of the role query above; closed also has to mean
    // inert, which is a separate claim aria-hidden does not make, so it is read off the
    // DOM node directly rather than through a role query that would never find it.
    const closed = document.querySelector('[role="dialog"][aria-label="history"]')
    expect(closed).not.toBeNull()
    expect(closed).toHaveAttribute('inert')
    expect(it.display()).toBe('3')

    await it.type('{Escape}')
    expect(it.display()).toBe('0')
  })

  it('leaves the keypad alone while the history is open', async () => {
    const it = calculator(answering('3'))
    await it.press('1', 'add', '2', 'equals')
    await it.press('history')

    await it.type('7')
    await it.press('close history')
    expect(it.display()).toBe('3')
  })
})

describe('the mode lever', () => {
  it('draws the extended keys only once it is pulled to extended', async () => {
    const it = calculator()
    expect(screen.queryByRole('button', { name: 'square root' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'power' })).toBeNull()

    await extended(it)
    expect(screen.getByRole('button', { name: 'square root' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'power' })).toBeInTheDocument()
    // The basic pad keeps every key it had, in the same place.
    expect(screen.getByRole('button', { name: 'divide' })).toBeInTheDocument()
  })

  // A switch that goes through has nothing left to say, so it gets out of the way rather
  // than leaving the pad it just chose hidden behind the panel that chose it.
  it('closes itself as soon as a mode is selected', async () => {
    const it = calculator(answering('3'))
    await it.choose('extended')

    expect(screen.queryByRole('dialog', { name: 'mode' })).toBeNull()
    expect(screen.getByRole('button', { name: 'square root' })).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'mode' }))
  })

  it('closes itself once a narrowing has been confirmed, but not while it asks', async () => {
    const it = calculator(answering('3'))
    await extended(it)
    await it.press('5', 'power')

    await it.choose('basic')
    expect(screen.getByRole('dialog', { name: 'mode' })).toBeInTheDocument()

    await it.press('Clear and switch')
    expect(screen.queryByRole('dialog', { name: 'mode' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'square root' })).toBeNull()
  })

  it('sends a one-key power as a single call and shows its answer', async () => {
    const sent: string[] = []
    const port: Port = (calculation) => {
      sent.push(`${calculation.left} ${calculation.operator} ${calculation.right}`)
      return Promise.resolve({ ok: true, result: '3' })
    }
    const it = calculator(port)
    await extended(it)
    await it.press('9', 'square root')

    expect(sent).toEqual(['9 power 1/2'])
    expect(it.display()).toBe('3')
  })

  it('leaves a pending operation standing while a one-key power resolves', async () => {
    const it = calculator(answering('3'))
    await extended(it)
    await it.press('5', 'add', '9', 'square root')

    expect(it.display()).toBe('5 + 3')
  })

  it('keeps the session when the alphabet widens', async () => {
    const it = calculator(answering('7'))
    await it.press('1', 'add')
    expect(it.display()).toBe('1 +')

    await extended(it)
    expect(it.display()).toBe('1 +')
  })

  it('leaves the extended keystrokes to the browser while basic is showing', async () => {
    const it = calculator()
    await it.press('5')

    await it.type('^', 'r')
    expect(it.display()).toBe('5')
  })

  it('does not let the lever reach scientific yet', async () => {
    const it = calculator()
    await it.choose('scientific')

    expect(screen.getByRole('radio', { name: 'scientific' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('radio', { name: 'basic' })).toHaveAttribute('aria-checked', 'true')
  })

  it('asks before a narrowing that would cost the calculation on screen', async () => {
    const it = calculator(answering('3'))
    await extended(it)
    await it.press('5', 'power')
    expect(it.display()).toBe('5 ^')

    await it.choose('basic')
    // The lever asks rather than deciding, and names the key that is in the way.
    expect(screen.getByRole('alert').textContent).toContain('^')

    await it.press('Cancel')
    await it.press('close mode')
    expect(it.display()).toBe('5 ^')
    // Cancelling springs the lever back: the extended pad is still the one showing.
    expect(screen.getByRole('button', { name: 'square root' })).toBeInTheDocument()
  })

  it('clears through the ordinary clear key when the narrowing is confirmed', async () => {
    const it = calculator(answering('3'))
    await extended(it)
    await it.press('1', 'add', '2', 'equals')
    await it.press('5', 'power')

    await it.choose('basic')
    await it.press('Clear and switch')

    expect(it.display()).toBe('0')
    expect(screen.queryByRole('button', { name: 'square root' })).toBeNull()

    // Clearing went through the clear key, so the tape marks it exactly as AC would.
    await it.press('history')
    expect(screen.getByLabelText('cleared')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'history' }).textContent).toContain('1 + 2')
  })

  it('never asks when nothing on screen needs the key being dropped', async () => {
    const it = calculator(answering('3'))
    await extended(it)
    await it.press('1', 'add', '2', 'equals')

    await it.choose('basic')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'square root' })).toBeNull()
  })

  // The question is about the session that was showing when it was asked. Closing the
  // panel has to take it with it, or reopening offers to clear work it was never about.
  it('does not keep a question that the panel was closed on', async () => {
    const it = calculator(answering('3'))
    await extended(it)
    await it.press('5', 'power')
    await it.choose('basic')
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await it.press('close mode')
    await it.press('clear', '7', 'add', '2')

    await it.press('mode')
    expect(screen.queryByRole('alert')).toBeNull()
    await it.press('close mode')
    expect(it.display()).toBe('7 + 2')
  })

  it('dismisses the question before the panel on Escape', async () => {
    const it = calculator(answering('3'))
    await extended(it)
    await it.press('5', 'power')
    await it.choose('basic')
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await it.type('{Escape}')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('dialog', { name: 'mode' })).toBeInTheDocument()

    await it.type('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'mode' })).toBeNull()
    expect(it.display()).toBe('5 ^')
  })

  it('moves focus into the panel on open, and back to the lever on close', async () => {
    const it = calculator()
    await it.press('mode')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'close mode' }))

    await it.press('close mode')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'mode' }))
  })
})
