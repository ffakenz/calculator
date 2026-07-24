import { env } from 'node:process'

import { calculatorAt } from '../src/api/calculator'

/**
 * The stack `compose.yml` serves: nginx on one published port, proxying the contract's
 * /api prefix to the service. Talking to it through that proxy is deliberate — it is the
 * path a browser takes, and nothing else covers the proxy.
 */
export const BASE_URL = env.CALCULATOR_BASE_URL ?? 'http://localhost:8080/api/v1'

/** The real adapter over the real wire — the same one `main` composes. */
export const service = calculatorAt(BASE_URL)
