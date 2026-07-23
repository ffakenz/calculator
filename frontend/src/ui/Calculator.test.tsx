import { describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import fc from 'fast-check'

import { Calculator } from './Calculator'
import { exactCalculator, unreachableCalculator } from '../../test/backend'
import type { Calculator as Port } from '../api/calculator'
import type { Outcome } from '../domain/outcome'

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

const calculator = (port: Port = exactCalculator) => {
  const user = userEvent.setup()
  render(<Calculator calculate={port} decimals={12} />)
  return {
    press: async (...labels: readonly string[]) => {
      for (const label of labels) await user.click(screen.getByRole('button', { name: label }))
    },
    type: async (...keystrokes: readonly string[]) => {
      for (const keystroke of keystrokes) await user.keyboard(keystroke)
    },
    value: () => screen.getByLabelText('value').textContent,
    expression: () => screen.getByLabelText('expression').textContent,
  }
}

describe('the calculator', () => {
  it('adds', async () => {
    const it = calculator()
    await it.press('1', 'add', '2', 'equals')
    expect(it.value()).toBe('3')
  })

  it('settles the pending operation on the next operator, without an equals', async () => {
    const it = calculator()
    await it.press('5', 'add', '3', 'multiply')
    expect(it.value()).toBe('8')
  })

  it('reads a percent as a hundredth', async () => {
    const it = calculator()
    await it.press('2', '0', '0', 'multiply', '1', '0', 'percent', 'equals')
    expect(it.value()).toBe('20')
  })

  it('stays exact through a value that has no finite decimal', async () => {
    const it = calculator()
    await it.press('1', 'divide', '3', 'equals')
    expect(it.value()).toBe('0.333333333333…')

    await it.press('multiply', '3', 'equals')
    expect(it.value()).toBe('1')
  })

  it('shows the exact fraction when the result is asked for it', async () => {
    const it = calculator()
    await it.press('1', 'divide', '3', 'equals')
    await it.press('value')
    expect(it.value()).toBe('1/3')
  })

  it('shows the expression above the result', async () => {
    const it = calculator()
    await it.press('3', '3', '0', 'multiply', '1', '.', '1', '6')
    expect(it.expression()).toBe('330 × 1.16')

    await it.press('equals')
    expect(it.value()).toBe('382.8')
  })

  it('repeats the last operation when equals is pressed again', async () => {
    const it = calculator()
    await it.press('2', 'add', '3', 'equals')
    expect(it.value()).toBe('5')

    await it.press('equals')
    expect(it.value()).toBe('8')
  })

  it('reports a division by zero and recovers on clear', async () => {
    const it = calculator()
    await it.press('1', 'divide', '0', 'equals')
    expect(screen.getByRole('alert').textContent).toMatch(/division by zero/i)

    await it.press('clear')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(it.value()).toBe('0')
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
    expect(it.value()).toBe('3')
  })

  it('can always be cleared, even from a request that never comes back', async () => {
    let hung = false
    const hangsOnce: Port = (calculation) => {
      if (hung) return exactCalculator(calculation)
      hung = true
      return new Promise(() => {})
    }
    const it = calculator(hangsOnce)
    await it.press('1', 'add', '2', 'equals')

    await it.press('clear')
    expect(it.value()).toBe('0')

    await it.press('7', 'add', '1', 'equals')
    expect(it.value()).toBe('8')
  })

  it('reports a backend it cannot reach', async () => {
    const it = calculator(unreachableCalculator)
    await it.press('1', 'add', '2', 'equals')
    expect(screen.getByRole('alert').textContent).toMatch(/could not be reached/i)
  })

  it('takes one operator between numbers, replacing rather than stacking', async () => {
    const it = calculator()
    await it.press('8', 'add', 'add', 'multiply', '2', 'equals')
    expect(it.value()).toBe('16')
  })

  it('deletes back to zero, then out of the calculation being built', async () => {
    const it = calculator()
    await it.press('1', '2', 'add', '3', '4')
    await it.press('backspace', 'backspace')
    expect(it.value()).toBe('0')

    await it.press('backspace')
    expect(it.value()).toBe('12')
    expect(it.expression()).toBe('')

    await it.press('backspace')
    expect(it.value()).toBe('0')
  })

  it('is driven from the keyboard too', async () => {
    const it = calculator()
    await it.type(...'12+3')
    expect(it.expression()).toBe('12 + 3')

    await it.type('{Enter}')
    expect(it.value()).toBe('15')

    await it.type(...'*4=')
    expect(it.value()).toBe('60')

    await it.type('c')
    expect(it.value()).toBe('0')
  })

  // Rather than restate the alias table, put the two keypads side by side: whatever a
  // keystroke is supposed to mean, it has to leave the calculator where the button of
  // that name would. Every alias is covered by being another way to reach one key.
  it('is the same calculator through the keyboard as through the keys', async () => {
    const drive = async (run: (pad: ReturnType<typeof calculator>) => Promise<void>) => {
      const pad = calculator()
      await run(pad)
      const shown = pad.value()
      cleanup()
      return shown
    }

    await fc.assert(
      fc.asyncProperty(fc.array(fc.constantFrom(...PAIRED), { minLength: 1, maxLength: 10 }), async (steps) => {
        const clicked = await drive((pad) => pad.press(...steps.map(([label]) => label)))
        const typed = await drive((pad) => pad.type(...steps.map(([, stroke]) => stroke)))
        expect(typed).toBe(clicked)
      }),
      { numRuns: 25 },
    )
  })

  it('leaves keystrokes that are not its own to the browser', async () => {
    const it = calculator()
    await it.press('5')

    // A modifier means the keystroke belongs to the browser: c clears, ⌘C copies.
    await it.type('{Control>}c{/Control}', '{Meta>}c{/Meta}', '{Alt>}5{/Alt}')
    expect(it.value()).toBe('5')

    await it.type('q', 'A', '!', '{Tab}', '{ArrowLeft}')
    expect(it.value()).toBe('5')
  })

  it('takes a leading minus as the sign of the first number', async () => {
    const it = calculator()
    await it.press('subtract', '5', 'equals')
    expect(it.value()).toBe('-5')
  })

  it('refuses a second decimal point', async () => {
    const it = calculator()
    await it.press('1', '.', '5', '.', '2')
    expect(it.value()).toBe('1.52')
  })
})
