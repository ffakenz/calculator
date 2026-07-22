# 6. Result Representation and Display Precision

## Status

Accepted — the "inputs stay decimal strings" clause is replaced by
[ADR 10](0010-every-result-is-a-valid-operand.md), so that a result can be chained
back as an operand. The result representation and display precision below stand.

## Motivation

ADR 3 carries numbers as decimal strings and defers *how many digits to render* to
the frontend, noting a rational has no canonical decimal form. ADR 5 says the exact
result "crosses losslessly" and "the endpoint does not round." For a non-terminating
rational these pull apart: `1/3` has no finite decimal, so a decimal result cannot be
both lossless and rendered. The tension has to resolve without making either ADR
false.

## Decision

- The result crosses the wire as the **exact rational in lowest terms**, as a
  string — `"1/3"`, `"5"`, `"-7/2"` (`big.Rat`'s canonical form). It is lossless and
  the endpoint never rounds, holding ADR 5. **Inputs stay decimal strings** (ADR 3):
  a human types a decimal, the service returns an exact rational, and the two
  grammars differ on purpose.
- **Display precision is the frontend's**, per ADR 3 — and now settled. The client
  renders the exact rational to at most a set number of **decimal places** (trailing
  zeros trimmed), read from an environment variable (`VITE_DISPLAY_DECIMALS`),
  **default 12**. When the exact value
  carries nonzero digits past that place, the client appends `…` to mark the
  truncation — every shown digit is an exact prefix, never a rounded lie. The exact
  fraction stays available (e.g. on toggle).
- Rendering a rational to decimals uses the platform's native `BigInt` long
  division — no dependency.

## Consequences

- Both ADRs hold at once: the wire is lossless (ADR 5); rendering is a frontend
  decision (ADR 3).
- Input and result grammars differ — decimal in, exact rational out — and the
  difference is visible in the OpenAPI spec.
- Precision is operable without touching the contract: an env var moves it, and the
  `…` keeps every truncated reading honest.
- The exact value is always recoverable in the client, so "show as a fraction" or a
  higher-precision mode is a render change, not a contract change.
- This covers the basic calculator's rationals only; the scientific number type
  (ADR 3) will carry values with no exact rational form, and revisits this then.
