import { describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Calculator } from '../src/ui/Calculator'
import { service } from './service'

/**
 * The rules a person would recognise, driven through the real components and answered by
 * the real service. The keypad goes inert while a request is in flight, and a click on an
 * inert key is swallowed rather than refused — so `press` refuses it here instead. A
 * sequence that presses a key mid-request then fails saying so, rather than waiting out
 * the timeout for a value that was never going to arrive. Each sequence below settles
 * with `settles` before pressing anything that would send again.
 */
const calculator = () => {
  const user = userEvent.setup()
  render(<Calculator calculate={service} decimals={12} />)
  return {
    press: async (...labels: readonly string[]) => {
      for (const label of labels) {
        const key = screen.getByRole('button', { name: label })
        expect(key, `the ${label} key is inert — a request is still in flight`).toBeEnabled()
        await user.click(key)
      }
    },
    settles: (shown: string) =>
      waitFor(() => expect(screen.getByLabelText('display').textContent).toBe(shown)),
    previous: () => screen.getByLabelText('previous').textContent,
    extended: async () => {
      await user.click(screen.getByRole('button', { name: 'mode' }))
      await user.click(screen.getByRole('radio', { name: 'extended' }))
      await user.click(screen.getByRole('button', { name: 'close mode' }))
    },
  }
}

describe('the calculator against the running service', () => {
  it('adds', async () => {
    const it = calculator()
    await it.press('1', 'add', '2', 'equals')
    await it.settles('3')
  })

  it('settles the pending operation on the next operator, without an equals', async () => {
    const it = calculator()
    await it.press('5', 'add', '3', 'multiply')
    // The answer is the left operand of the operator that confirmed it, so the display
    // reads as the expression it has become rather than as a bare result.
    await it.settles('8 ×')
    expect(it.previous()).toBe('5 + 3')
  })

  // A leading operator takes the zero on the display as its left operand, so a leading
  // minus is the ordinary 0 − n — proven here against the service that computes it.
  it('takes a leading minus as the sign of the first number', async () => {
    const it = calculator()
    await it.press('subtract', '5', 'equals')
    await it.settles('-5')
  })

  it('builds the expression in the display and lifts it to the pill on submit', async () => {
    const it = calculator()
    await it.press('3', '3', '0', 'multiply', '1', '.', '1', '6')
    expect(screen.getByLabelText('display').textContent).toBe('330 × 1.16')
    expect(it.previous()).toBe('')

    await it.press('equals')
    await it.settles('382.8')
    expect(it.previous()).toBe('330 × 1.16')
  })

  // Nothing rounds anywhere between the keypad and the service, so the thirds come back
  // together (ADR 3, ADR 6): the display truncates, the value behind it does not.
  it('stays exact through a value that has no finite decimal', async () => {
    const it = calculator()
    await it.press('1', 'divide', '3', 'equals')
    await it.settles('0.333333333333…')

    await it.press('multiply', '3', 'equals')
    await it.settles('1')
  })

  it('reads a percent as a hundredth', async () => {
    const it = calculator()
    await it.press('2', '0', '0', 'multiply', '1', '0', 'percent')
    await it.settles('200 × 0.1')

    await it.press('equals')
    await it.settles('20')
  })

  it('repeats the last operation when equals is pressed again', async () => {
    const it = calculator()
    await it.press('2', 'add', '3', 'equals')
    await it.settles('5')

    await it.press('equals')
    await it.settles('8')
  })

  it('reports the service refusing to divide by zero', async () => {
    const it = calculator()
    await it.press('1', 'divide', '0', 'equals')
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/division by zero/i))

    await it.press('clear')
    expect(screen.queryByRole('alert')).toBeNull()
    await it.settles('0')
  })

  it('raises to a power the service computes exactly', async () => {
    const it = calculator()
    await it.extended()
    await it.press('5', 'power', '3', 'equals')
    await it.settles('125')
    expect(it.previous()).toBe('5 ^ 3')
  })

  // The √ key is one power against a constant exponent (ADR 14) — proven here to be a
  // single call the service answers, not arithmetic this side performs.
  it('answers a root that is exact', async () => {
    const it = calculator()
    await it.extended()
    await it.press('9', 'square root')
    await it.settles('3')
  })

  // The other half of ADR 14: the domain refuses rather than approximating, and the
  // refusal arrives as a typed failure the display can report.
  it('reports the service refusing a root with no exact rational value', async () => {
    const it = calculator()
    await it.extended()
    await it.press('2', 'square root')
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/exact rational/i))

    await it.press('clear')
    expect(screen.queryByRole('alert')).toBeNull()
    await it.settles('0')
  })

  it('reads a reciprocal as one over what is showing', async () => {
    const it = calculator()
    await it.extended()
    await it.press('4', 'reciprocal')
    await it.settles('0.25')
  })

  // A one-key power replaces what is showing without disturbing the operation waiting
  // on it, the way a percent does — but unlike a percent it is the user's own
  // calculation, so it reaches the tape.
  it('leaves a pending operation standing while a root resolves', async () => {
    const it = calculator()
    await it.extended()
    await it.press('5', 'add', '9', 'square root')
    await it.settles('5 + 3')

    await it.press('equals')
    await it.settles('8')

    await it.press('history')
    const tape = screen.getByRole('dialog', { name: 'history' })
    // The tape renders every operand as the decimal the display would (ADR 6), so the
    // constant exponent behind the √ key reads 0.5 rather than the 1/2 that was sent.
    expect(tape.textContent).toContain('9 ^ 0.5')
    expect(tape.textContent).toContain('5 + 3')
  })

  it('keeps a tape of the session, across a clear, against the real service', async () => {
    const it = calculator()
    await it.press('1', '2', 'add', '8', 'equals')
    await it.settles('20')

    await it.press('clear')
    await it.press('3', 'multiply', '4', 'equals')
    await it.settles('12')

    await it.press('history')
    const tape = screen.getByRole('dialog', { name: 'history' })
    expect(tape.textContent).toContain('12 + 8')
    expect(tape.textContent).toContain('3 × 4')
    expect(screen.getByLabelText('cleared')).toBeInTheDocument()
  })
})
