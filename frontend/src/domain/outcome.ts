import type { components } from '../api/schema'

/**
 * The contract's codes (ADR 4, 14) plus the one failure that is the client's own: a
 * backend that could not be reached, or an answer that was not the union the contract
 * describes. They share a channel because the display has one place to say what went
 * wrong, and the code is what distinguishes them.
 */
export type ErrorCode = components['schemas']['ErrorCode'] | 'UNREACHABLE'

export type Failure = { readonly code: ErrorCode; readonly message: string }

export type Outcome =
  | { readonly ok: true; readonly result: string }
  | { readonly ok: false; readonly error: Failure }
