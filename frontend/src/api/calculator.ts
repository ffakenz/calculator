import createClient from 'openapi-fetch'

import type { components, paths } from './schema'
import { parseRational } from '../domain/rational'
import type { Outcome } from '../domain/outcome'

type Calculation = components['schemas']['BinaryOperation']

/** The contract's own codes, which are narrower than the display's: no UNREACHABLE. */
type ContractCode = components['schemas']['ErrorCode']

/**
 * Those codes as values (ADR 4). The generated types are erased at runtime, so the set
 * has to exist as values too — and it is built so that the compiler proves it is exactly
 * the enum: the mapped key type admits no member missing, `satisfies` admits none extra,
 * and binding each value to its own key `K` is what makes a mistyped entry an error
 * rather than another valid record. Since the generated types are the contract (ADR 7),
 * a code added to docs/api-spec.yml fails `tsc` here rather than waiting for a test.
 */
const CODES = {
  MALFORMED_INPUT: 'MALFORMED_INPUT',
  DIVISION_BY_ZERO: 'DIVISION_BY_ZERO',
  UNREPRESENTABLE_RESULT: 'UNREPRESENTABLE_RESULT',
} as const satisfies { [K in ContractCode]: K }

export const CONTRACT_CODES: readonly ContractCode[] = Object.values(CODES)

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
  if (!isRecord(body)) return UNINTELLIGIBLE
  // The result is not merely a string: it is fed straight back as the next operand
  // (ADR 10), so a success that does not parse as a number is not a success.
  if (body.ok === true && typeof body.result === 'string' && parseRational(body.result).some) {
    return { ok: true, result: body.result }
  }
  if (body.ok === false && isRecord(body.error)) {
    const { code, message } = body.error
    if (isContractCode(code) && typeof message === 'string') return { ok: false, error: { code, message } }
  }
  return UNINTELLIGIBLE
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

// Membership settles the type on its own: nothing but a string can equal one of these.
const isContractCode = (value: unknown): value is ContractCode =>
  CONTRACT_CODES.some((code) => code === value)

const unreachable = (message: string): Outcome => ({ ok: false, error: { code: 'UNREACHABLE', message } })

const UNINTELLIGIBLE = unreachable('the service answered with something that is not a calculation')
