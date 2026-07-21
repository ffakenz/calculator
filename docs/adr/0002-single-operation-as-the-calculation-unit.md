# 2. Single Operation as the Calculation Unit

## Status

Accepted

## Motivation

The frontend and backend need a shared representation of "a calculation." Two
products hide here: a **basic** calculator — single operations chained left to
right, no precedence — and a **scientific** one — full expressions with precedence
and parentheses over a recursive AST. That split runs deeper than syntax; it also
decides the number domain (ADR 3) and the error set (ADR 4). We build the basic
calculator now. The expression evaluator is where this is headed, but building it
now trades correctness and clarity for unused generality.

## Decision

- Represent a calculation as a single operation, modelled as a **tagged union
  discriminated by a `kind` field**. Ship one variant in v1: `binary` — one
  operator and two operands, `{ kind: "binary", operator, left, right }` (operand
  and result types in ADR 3).
- Name, but do not ship, the variants the union grows into: `unary` (one operand)
  and `expression` (the scientific calculator). The discriminant is the seam —
  adding them later breaks no existing client.
- Make the shipped shape **structural, not validated**: the accepted type is
  exactly the binary variant, so a third operand or a nested sub-expression is
  unrepresentable rather than rejected at runtime.
- Evaluate the operation with a total function shaped as a **fold**, so operands
  can later widen to sub-expressions without reshaping it. The binary variant is
  the expression tree's depth-1 degenerate case.

## Consequences

- The required operations are met with the smallest honest contract, and the
  accepted type proves exactly what the service can evaluate.
- The basic → scientific path is additive across the board — a new `kind`, the
  scientific number type (ADR 3), a richer error set (ADR 4) — with no change to
  what ships now.
- Statefulness composes cleanly: an accumulator or history is a thin effect shell
  folding operations over a stored value, leaving the arithmetic core pure.
- Multi-operand calculations are expressed by chaining operations left to right;
  true precedence waits for the deferred `expression` variant.
