import { afterEach, describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'

import { calculatorAt, CONTRACT_CODES } from './calculator'
import { enumOf, patternOf } from '../../test/contract'

const codes = [...enumOf('ErrorCode'), 'UNREACHABLE']
const results = patternOf('RationalString')

// Every way an exchange can go wrong, including ways the contract forbids — because
// a client that only survives well-formed answers is not total.
const answers: fc.Arbitrary<() => Promise<Response>> = fc.oneof(
  fc.constant(() => Promise.reject(new TypeError('Failed to fetch'))),
  fc.constant(() => Promise.resolve(new Response('not json at all', { status: 200 }))),
  fc.constant(() => Promise.resolve(new Response(null, { status: 204 }))),
  fc.constant(() => Promise.resolve(new Response('{}', { status: 500 }))),
  fc
    .integer({ min: 200, max: 599 })
    .map(
      (status) => () =>
        Promise.resolve(
          new Response(JSON.stringify({ ok: false, error: { code: 'MALFORMED_INPUT', message: 'x' } }), {
            status,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
    ),
  fc
    .string()
    .map(
      (result) => () =>
        Promise.resolve(
          new Response(JSON.stringify({ ok: true, result }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
    ),
)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the calculator port', () => {
  it('knows exactly the codes the contract defines', () => {
    expect([...CONTRACT_CODES].sort()).toEqual([...enumOf('ErrorCode')].sort())
  })

  it('answers with an outcome however the exchange goes', async () => {
    await fc.assert(
      fc.asyncProperty(answers, async (answer) => {
        vi.stubGlobal('fetch', answer)
        const outcome = await calculatorAt('http://calculator.test/api/v1')({
          kind: 'binary',
          operator: 'add',
          left: '1',
          right: '2',
        })
        // A success is only a success if it carries a result the contract could have
        // sent — this value is fed straight back as the next operand.
        if (outcome.ok) {
          expect(outcome.result).toMatch(results)
        } else {
          expect(codes).toContain(outcome.error.code)
        }
      }),
    )
  })
})
