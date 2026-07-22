import createClient from 'openapi-fetch'

import type { components, paths } from './schema'
import { parseRational } from '../domain/rational'
import type { ErrorCode, Outcome } from '../domain/outcome'

type Calculation = components['schemas']['BinaryOperation']

/**
 * The codes the contract defines (ADR 4). The generated types are erased at runtime,
 * so the set has to exist as values too; a test holds this list against the enum in
 * docs/api-spec.yml, which is what keeps the two from drifting.
 */
export const CONTRACT_CODES: readonly components['schemas']['ErrorCode'][] = [
  'MALFORMED_INPUT',
  'DIVISION_BY_ZERO',
]

/**
 * The port the session's commands are run through: one calculation in, one outcome
 * out. Nothing else in the app talks to the backend, and nothing that calls this
 * needs to know it is HTTP.
 */
export type Calculator = (calculation: Calculation) => Promise<Outcome>

/**
 * The adapter, built on the generated client (ADR 7). It is total: a domain failure
 * carried at 200, a boundary rejection at 400, an unreachable service and a body that
 * is not the union all come back as an Outcome, so no caller has to catch anything.
 *
 * The answer is parsed rather than trusted. The generated types say what the contract
 * promises, not what arrived — an intermediary, a stray proxy error, a service at the
 * wrong address can all put something else on the wire, and a claim the compiler
 * cannot check at runtime is a claim this boundary has to check itself.
 */
export const calculatorAt = (baseUrl: string): Calculator => {
  const client = createClient<paths>({ baseUrl })

  return async (calculation) => {
    try {
      const { data, error } = await client.POST('/calculations', { body: calculation })
      return readOutcome(data ?? error)
    } catch {
      return unreachable('the calculator service could not be reached')
    }
  }
}

const readOutcome = (body: unknown): Outcome => {
  if (!isRecord(body)) return unintelligible()
  // The result is not merely a string: it is fed straight back as the next operand
  // (ADR 10), so a success that does not parse as a number is not a success.
  if (body.ok === true && typeof body.result === 'string' && parseRational(body.result).some) {
    return { ok: true, result: body.result }
  }
  if (body.ok === false && isRecord(body.error)) {
    const { code, message } = body.error
    if (isContractCode(code) && typeof message === 'string') return { ok: false, error: { code, message } }
  }
  return unintelligible()
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isContractCode = (value: unknown): value is ErrorCode =>
  typeof value === 'string' && CONTRACT_CODES.some((code) => code === value)

const unintelligible = (): Outcome => unreachable('the service answered with something that is not a calculation')

const unreachable = (message: string): Outcome => ({ ok: false, error: { code: 'UNREACHABLE', message } })
