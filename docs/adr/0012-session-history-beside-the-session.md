# 12. Session History Beside the Session

## Status

Accepted

## Motivation

The calculator now keeps a history: a tape of what was calculated. That tape must
survive AC — clearing the calculator is not forgetting what you did — so the record
has to outlive the session state it sits beside.

`Session` carries two properties that make a stronger claim than that, and both
compare the whole session by equality. One asserts that AC returns the session to
`initial` from whatever keys came before it; the other, that enough deletes reach
`initial` too. Holding a growing tape inside `Session` would weaken both — from
"equals `initial`" to "equals `initial`, except for the history" — which is a claim
about the tape's own accumulation, not about the session returning anywhere, and a
much worse proof of what AC and delete are supposed to guarantee.

## Decision

- History is a separate pure module, `src/domain/history.ts`, folded **beside** the
  session in the component's reducer rather than held inside `Session`. `Session`
  keeps no reference to it.
- It records only what the user **composed**: a calculation whose `Awaiting.then` is
  `hold` (an operator confirming a pending one) or `settle` (`=`, or a repeat of the
  last operation). It never records a `substitute` — the calls the calculator issues
  on the user's behalf for `%` and `±`. This is the same predicate `Session.last`
  already reads for the display pill (ADR 11), so the pill and the tape can never
  disagree about what counts as a calculation.
- A clear appends a **mark** rather than truncating the tape — a dotted separator
  between what came before and what comes after. `record` refuses to let a mark lead
  the tape or follow another mark, so the tape never opens with one and marks never
  run back to back.

## Consequences

- `Session` keeps both proofs — AC to `initial`, enough deletes to `initial` — exactly
  as strong as they were; the tape never enters what they compare.
- History gets its own laws under `fast-check`, beside `Session`'s: append-only, a
  mark never leads the tape, consecutive marks collapse into one, and every composed
  calculation is recorded exactly once.
- The composition costs no new seam: it happens at the reducer, which already folds
  an outcome back into the session, so stepping the history alongside it is one more
  field on the same step, not a second place to keep in sync by hand.
- The cost is that the two folds must be stepped together. The component's reducer is
  now the only place that knows both; a caller stepping the session on its own —
  through `reduce` directly, say — would silently lose the tape.
