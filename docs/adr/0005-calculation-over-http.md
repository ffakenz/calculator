# 5. Calculation over HTTP

## Status

Accepted

## Motivation

ADRs 2–4 fix *what* a calculation is — an operation union, exact-rational numbers,
a typed failure set. This one fixes how a client asks for one over HTTP, and two
frictions decide it.

A calculation is a **safe, idempotent function**, which argues for `GET` or the
`QUERY` method (RFC 10008). But the request is a discriminated `{ kind, … }` union,
and a structured, growing object wants a request body — which `GET` cannot carry,
and which browsers cannot yet carry over `QUERY`.

Separately, HTTP status codes describe *resource* fate, while we expose an
*operation*. Forcing every domain outcome into a status code reports normal
arithmetic — dividing by zero — as an HTTP fault, and pollutes the one signal (the
`4xx` rate) that should mean "a client sent a request we could not accept."

## Decision

- Expose one endpoint, `POST /api/v1/calculations`. The request body is the
  operation union of ADR 2; the response body is a **result-or-error union** —
  `{ ok: true, result }` or `{ ok: false, error }` — with numbers per ADR 3 and
  `error` the coded object of ADR 4. The status varies; the body shape does not.
- **Decode strictly**: an unknown `kind`, a missing field, or an unknown extra
  field is rejected — so ADR 2's "a third operand is unrepresentable" holds at the
  wire, not only in the type.
- Map a failure to a status by **which layer failed**, not by severity:
  - `MALFORMED_INPUT` — a boundary failure; the request never satisfied the
    contract → **`400`**.
  - `DIVISION_BY_ZERO` — a domain failure; a valid request whose result is a typed
    failure → **`200`**, carried in the response union like any result.
- `POST` stands in for the semantically exact `QUERY`, chosen only because browsers
  do not yet carry `QUERY`. The body is identical under both, so the swap is a
  method change with no contract change — a follow-up, not built now.

## Consequences

- The contract is symmetric — a union in, a union out — and the response union is
  transport-agnostic: the same value a later WebSocket mode would carry in a
  message, where no HTTP status exists.
- The `4xx` rate stays truthful — it means a malformed request, the thing worth
  alerting on. Domain failures never inflate it; they are observed as an
  application metric keyed by error code.
- A client branches by layer: on status (did the request reach the contract), then
  on `ok` (did the operation succeed) — matching a frontend's split between "the
  app is broken" and an inline "cannot divide by zero."
- `GET` caching and idempotency semantics are forgone; for a calculator both are
  marginal, and neither survives a request body regardless.
- The exact result crosses losslessly; how many decimal digits to render it — a
  non-terminating rational like `1/3` has no finite decimal form — stays the
  frontend display decision deferred in ADR 3. The endpoint does not round.
