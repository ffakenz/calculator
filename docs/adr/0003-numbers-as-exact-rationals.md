# 3. Numbers as Exact Rationals

## Status

Accepted — the wire decision's "decimal strings" clause is replaced by
[ADR 10](0010-every-result-is-a-valid-operand.md), which widens operands to exact
rationals. Everything else here stands.

## Motivation

The basic calculator's headline property is correctness, and IEEE-754 floats fail
it on the first example a user tries: `0.1 + 0.2` is not `0.3`. The four basic
operations are closed over the rationals, so an exact rational domain gets every
basic calculation right by construction — and, as a bonus, removes NaN, infinity,
and overflow as possible states entirely (ADR 4).

## Decision

- Model operands and results as a domain `Number` type — a smart-constructed value
  whose existence proves it is a valid number. Its implementation is Go's
  `math/big.Rat`; nothing above the boundary references `big.Rat` directly.
- Carry numbers across the wire as **decimal strings**, never JSON numbers: a JSON
  number is a float64 and would lose exactness before the backend parsed it,
  defeating the point. The boundary parses the string into a `Number` and rejects
  a malformed one (ADR 4).
- The rational domain is closed under `+ − × ÷` (guarding ÷0), negate, percentage,
  and integer powers — the operations the basic calculator can host. Square root
  and fractional powers escape it (`√2` is irrational) and belong to the scientific
  number type, defined when that mode lands.

## Consequences

- Every basic calculation is exact — no rounding, no float surprises.
- `big.Rat` sits behind `Number` and can be swapped without touching the domain.
- A rational has no canonical decimal form (`1/3`), so display precision — how many
  digits to render — is a frontend decision, recorded when the UI is designed.
