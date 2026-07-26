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
  on the user's behalf for `%` and `±`. This is the same `Awaiting.then` predicate
  `Session.last` reads for the display pill (ADR 11): both agree on what counts as
  *composed*. They part ways on failure — `applyOutcome` returns before it reaches
  that predicate when a calculation fails, so `Session.last` never advances past the
  last calculation that answered, while the tape's `afterOutcome` already knows the
  outcome failed and records it anyway, as a `failure` entry beside what caused it. A
  pill that could show a failed calculation would be the stranger display; a tape
  that hid one would be the worse record.
- A clear appends a **mark** rather than truncating the tape — a dashed separator
  between what came before and what comes after. So does a delete that unwinds a
  pending operator off the tape, even though nothing was cleared: `1 + 2 =` then `×`
  then Backspace marks the tape exactly as AC would, and the UI labels every mark
  `cleared` regardless of which one produced it. `record` refuses to let a mark lead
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
- The tape is unbounded: nothing caps or trims it, so a long session in one tab keeps
  every calculation in memory for as long as the tab stays open.
- A tape entry renders the same truncated decimal the main display would (ADR 6), but
  unlike the display it has no tap-to-reveal: once truncated, an entry's exact
  fraction is not reachable again.
