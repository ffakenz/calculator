import { describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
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

const calculator = (port: Port = answering('42')) => {
  const user = userEvent.setup()
  render(<Calculator calculate={port} decimals={12} />)
  return {
    press: async (...labels: readonly string[]) => {
      for (const label of labels) await user.click(screen.getByRole('button', { name: label }))
    },
    type: async (...keystrokes: readonly string[]) => {
      for (const keystroke of keystrokes) await user.keyboard(keystroke)
    },
    display: () => screen.getByLabelText('display').textContent,
    previous: () => screen.getByLabelText('previous').textContent,
  }
}

/** One calculator, driven to a standstill, so two ways of driving it can be compared. */
const drive = async (run: (pad: ReturnType<typeof calculator>) => Promise<void>) => {
  const pad = calculator()
  await run(pad)
  const shown = pad.display()
  cleanup()
  return shown
}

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
  })

  // The property above draws randomly, so on its own an alias is only probably exercised —
  // `/` was the one that kept slipping through. This walks the table so every one lands.
  it('understands every keystroke its keypad draws a button for', async () => {
    for (const [label, stroke] of PAIRED) {
      const clicked = await drive((pad) => pad.press(label))
      const typed = await drive((pad) => pad.type(stroke))
      expect(typed, `${stroke} should reach the ${label} key`).toBe(clicked)
    }
  })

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
