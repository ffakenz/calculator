# 4. Typed Failures with Stable Error Codes

## Status

Accepted

## Motivation

Expected failures are part of a calculator's domain, not exceptional events: users
divide by zero and mistype operands. They must be modelled in the type system and
returned, never thrown or panicked — Go reserves `panic` for the unrecoverable.
The exact rational domain (ADR 3) also settles which failures exist: rationals have
no NaN, infinity, or overflow, so those states cannot arise for the basic
operations.

## Decision

- Evaluation returns a result-or-error; every operation is a total function over
  its input type, and expected failures are typed values, not exceptions.
- The basic calculator has exactly two failure kinds, each a stable, documented
  error code:
  - `DIVISION_BY_ZERO` — a domain failure, division with a zero divisor.
  - `MALFORMED_INPUT` — a boundary failure: an operand that is not a well-formed
    number, or an unknown operator.
- Serialize a failure as a JSON error object carrying the code and a human-readable
  message: the code is the contract, the message is for people.
- Defer the scientific error set — NaN, ±infinity, overflow, root of a negative —
  to the scientific number type (ADR 3), where those states first become possible.

## Consequences

- Callers branch on a closed, documented set of codes, not on parsed prose.
- The basic surface is small enough to test exhaustively — two failure modes, both
  reachable from the API boundary.
- Scientific operations will add codes without changing the existing ones: the set
  grows, it does not churn.
- No failure escapes as a panic or an untyped error; the boundary is the only place
  raw input becomes a `Number`.
