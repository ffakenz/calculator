# 10. Every Result Is a Valid Operand

## Status

Accepted

## Motivation

A calculator chains. `200 × 10 % =` is not one calculation but three, and `1 ÷ 3 × 3`
is two: the client sends an operation, takes the result, and sends it back as the left
operand of the next one. ADR 2 makes that the architecture — one operation per
request, the chain assembled by the caller — so the chain is only sound if the service
can consume what it produces.

It cannot. ADR 3 carries operands as **decimal strings** (`^-?\d+(\.\d+)?$`) and ADR 6
returns results as **exact rationals in lowest terms** (`^-?\d+(/[1-9]\d*)?$`), calling
the difference deliberate: a human types a decimal, the service answers exactly. The
two grammars are disjoint on every proper fraction. `1 ÷ 3` answers `"1/3"`, and `"1/3"`
is not an operand — so the very next keypress has nothing legal to send. The gap is not
an edge case: it opens on the first non-terminating division.

Three ways out. **Truncate** the result to some decimal place and send that — which
buys chaining by giving up the exactness that ADR 3 exists to provide, silently, in the
middle of a calculation. **Refuse** to chain from a non-terminating result — honest,
but it makes `1 ÷ 3 × 3` a failure the mathematics does not have. Or **widen the
operand grammar** so that a result is spellable as an operand.

## Decision

- Operands accept **exact rationals as well as decimals**:
  `^-?\d+(\.\d+|/[1-9]\d*)?$`. The spec's `DecimalString` becomes `OperandString`;
  `RationalString` is untouched, so results stay in lowest terms.
- This makes `RationalString` a **strict subset** of `OperandString`, which is the
  decision stated as a property: *every result the service returns is a valid operand*.
  It is enforced as such — a domain property that `ParseOperand` accepts the rendering
  of any evaluation, and a contract property that every string the spec's result
  grammar admits its operand grammar admits too.
- `ParseDecimal` becomes `ParseOperand`. The grammar gate still runs before
  `big.Rat.SetString`, and still for the reason ADR 3's boundary gives: `SetString`
  eagerly reads exponent and hex forms this contract does not admit, so `1e1000000`
  would buy a million-digit numerator for nine bytes. A fraction costs what its length
  says, so admitting one does not weaken the bound.
- A zero denominator is refused by the **grammar** — `[1-9]\d*` cannot spell `/0` — so
  `1/0` is `MALFORMED_INPUT` at the boundary, not `DIVISION_BY_ZERO` from the domain.
  The codes keep meaning what ADR 4 says they mean: a value that was never a number
  versus an operation that has no answer.
- This replaces the clause **"inputs stay decimal strings"** in ADR 6, and with it the
  half of ADR 3's wire decision that named decimal strings as the only operand form.
  Both records keep their bodies; their Status lines name this one.

## Consequences

- The chain is **closed and exact end to end**. `1 ÷ 3 × 3` returns `1`, not
  `0.999999999999`. No step rounds, so no sequence of steps accumulates error.
- `%` and `±` become ordinary chained binary operations — `x ÷ 100`, `0 − x` — rather
  than operations the contract cannot express. The frontend needs no local arithmetic
  and no escape from the generated types.
- The input grammar is wider than what a keypad can type, and deliberately so: it is
  the grammar of *what the service says*, not of what a human enters. The frontend's
  entry model still produces decimals only.
- Operand and result grammars are no longer symmetric in the other direction: the
  service accepts `2/4` and answers `1/2`. Acceptance is generous, output is canonical
   — the usual robustness split, and lowest terms remains a proven property of results.
- One more parse path enters the boundary. It is the same `big.Rat.SetString` call
  behind the same regexp gate, and the fuzz target covers it.
- The scientific number type (ADR 3) will widen this grammar again rather than replace
  it, since values with no exact rational form need a third spelling.
