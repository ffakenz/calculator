# 14. Exponentiation in the Rational Domain

## Status

Accepted

## Motivation

Extended mode (ADR 13) needs the operations the basic keypad is missing but the exact
domain can still host. ADR 3 already drew that line and put exponentiation on our side
of it: the rational domain is closed under `+ − × ÷`, negate, percentage, and **integer
powers**, while square root and fractional powers escape it and belong to the scientific
number type. So the operation is admissible; what needed deciding is how to spell it,
and what to do with the exponents that fall off the edge ADR 3 drew.

The obvious home looked like the `unary` variant ADR 2 reserved — `x²` and `√` read as
one-operand operations. But `Operator.apply(left, right)` is binary by signature, and
`mapping.Decode` is a single flat struct with `RejectUnknownMembers`. A `unary` variant
would restructure the decoder into a two-pass discriminated decode and rewrite two
contract tests, to express something `power` already expresses: `x²` is `x^2`, `√x` is
`x^(1/2)`, `1/x` is `x^-1`. The reserved variant should be spent on operations that
genuinely take one operand, not on the ones that only look like it.

## Decision

- `power` is a fifth **binary** operator, not a new `kind`. It costs one sealed struct
  beside `addition` and `division`, one `ParseOperator` case, and one enum member in the
  contract; `mapping/decode.go` does not change at all. `unary` and `expression` stay
  reserved exactly as ADR 2 left them.
- Exponentiation is **exact or not at all**. `x^(p/q)` answers only when the exact `q`-th
  roots of the numerator and denominator both exist, then raises them to `p`. `9^(1/2)`
  is `3` and `8^(1/3)` is `2`; `2^(1/2)` has no rational value and is refused. The
  backend never approximates, so ADR 3's line survives contact with the square-root key
  rather than being quietly crossed by it.
- One new code, `UNREPRESENTABLE_RESULT`, carried inside the union at **200** — a domain
  failure like `DIVISION_BY_ZERO`, not a boundary failure. The input was well formed and
  the arithmetic was attempted; there is simply no exact rational to return, so it must
  not inflate the 4xx rate (ADR 4). The set grows, it does not churn.
- That one code covers two causes — no exact rational form, and a result too large to
  represent — because the caller can do nothing different about either. The message
  distinguishes them; the code is the contract.
- The size guard is part of the decision, not an implementation detail. `2^99999999999`
  fits the 64KB body cap and would exhaust memory before returning, so the result's bit
  length is bounded *before* any multiplication happens. Refusing to compute is the only
  total answer available.
- `0^0` is `1`, the standard convention for an integer exponent. `0^negative` is a
  reciprocal of zero and reuses the existing `DIVISION_BY_ZERO` rather than inventing a
  second name for it.

## Consequences

- The extended keypad's `x²`, `x³`, `√` and `1/x` are each **one** call against a
  constant right operand — `"2"`, `"3"`, `"1/2"`, `"-1"` — all of which the operand
  grammar already admits. The frontend still performs no arithmetic of its own, which is
  the property ADR 10 was written to secure.
- ADR 3 and ADR 4 are extended along the lines they anticipated, not superseded: powers
  were already declared in-domain, and the error set was already declared growable.
- The cost is that `2 √` fails where a pocket calculator answers. That is honest for a
  calculator whose whole premise is exactness, and surprising for anyone who does not
  know that. It is also the sharpest possible argument for the scientific number type,
  which is what would make it answer.
- The integer `q`-th root is hand-rolled: `big.Rat` has no `Sqrt` and `big.Int` has no
  `Root`, so Newton's method on `big.Int` carries it, proven by the property that a
  returned root raised to `q` reproduces the input exactly.
- `DIVISION_BY_ZERO` is no longer the only failure evaluation can produce, so the domain
  property that asserted it widens to name both codes. That test tightening is the point
  of having written it that way.
- `ʸ√x` is **not** shipped. It needs `power(x, 1/y)`, and spelling `1/y` from a typed `y`
  is either arithmetic in the frontend — the thing ADR 10 removed — or a second operator
  earning its own record. Neither is worth one key here.
