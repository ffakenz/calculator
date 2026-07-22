import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Calculator } from './Calculator'
import { exactCalculator, unreachableCalculator } from '../../test/backend'
import type { Calculator as Port } from '../api/calculator'

const calculator = (port: Port = exactCalculator) => {
  const user = userEvent.setup()
  render(<Calculator calculate={port} decimals={12} />)
  return {
    press: async (...labels: readonly string[]) => {
      for (const label of labels) await user.click(screen.getByRole('button', { name: label }))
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

  it('deletes back to zero', async () => {
    const it = calculator()
    await it.press('5', '2', 'backspace', 'backspace')
    expect(it.value()).toBe('0')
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
