# 7. OpenAPI as the Contract Source; Generated TypeScript Client

## Status

Accepted

## Motivation

ADR 5 fixes the HTTP contract — one endpoint, a union in, a union out, a status that
turns on which layer failed. Frontend and backend must agree on it exactly. Two ways
to stay agreed: hand-write the types on each side and trust they stay aligned, or
derive the client from one machine-readable contract. Hand-written types drift from
the server the first time either side changes, and the contract stops being the
single thing both obey.

## Decision

- `docs/api-spec.yml` — **OpenAPI 3.1** — is the **single source of truth** for the
  HTTP contract of ADR 5.
- The frontend's TypeScript client — request and response types and the typed
  `fetch` call — is **generated from that spec, never hand-written**. Generator:
  `openapi-typescript` (types) with `openapi-fetch` (a small typed `fetch` wrapper
  driven by those types), approved as a dependency (see the
  [frontend overview](../../frontend/docs/overview.md)).
- The generated file is a **build artifact**: reviewed, regenerated from the spec,
  and never edited by hand.
- The backend enforces the same contract at its boundary (strict decode, ADR 5). The
  spec is the shared reference; the backend stays the authority — a
  client-constructed value is never trusted
  (prompt-history [002](../prompts/0002-top-down-the-api-surface.md)).

## Consequences

- The contract is DRY: change the spec, regenerate, and a mismatch surfaces as a
  TypeScript compile error rather than a runtime surprise.
- The client's types prove a request conforms before it is sent — advisory, with the
  backend still enforcing.
- The generator is a dependency and a build step: the price of the guarantee.
- Swapping generators, or generating a Go type from the same spec, stays a local
  change — the spec is the asset, not the generated code.
