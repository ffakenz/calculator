# Prompt History 015 — The Mode Lever And The Extended Keypad

Date: 2026-07-26

[014](0014-the-session-history-panel.md) left a clock in the calculator's top-left corner
opening a tape of the session. This record is the branch below it, `feat/calculator-modes`,
cut from `feat/session-history` while that one was still in review. The user asked for a
menu under the clock — a lever pulled like a checkbox, but with three stops instead of two —
selecting the calculator's mode: the basic pad as it stands, an *extended* one carrying
"any operation that can be expressed in terms of a binary operation and is missing from the
calculator", and a *scientific* one for parentheses and whole expressions, explicitly scoped
to a later feature but to be sat at the baseline now. The instruction that shaped everything
else was one sentence long: **"Do not mess with the UI or its location."**

**Outcome:** a lever below the clock opens a `role="dialog"` panel holding a three-stop
radiogroup; extended adds one column to the keypad — `x²`, `x³`, `√`, `xʸ`, `1/x` — each one
`power` call against a constant exponent, and scientific is drawn but not yet selectable.
The backend grew a fifth binary operator that is exact or refused, recorded as
[ADR 14](../adr/0014-exponentiation-in-the-rational-domain.md), and the modes themselves as
[ADR 13](../adr/0013-calculator-modes-as-a-nested-alphabet.md). Eleven commits — eight to
build it and three to repair what review found (§9). `make ci` green throughout, ending at
7 files, 77 tests in the fast suite, up from the 54 this branch was cut from;
`make frontend-integration` green at 14, up from 9.

---

### 1. The feature straddled a line the repo had already drawn

"Exponential or root, square root" sounds like one request. It is two. ADR 3 had already
ruled, in a sentence written long before this branch: the rational domain is closed under
`+ − × ÷`, negate, percentage **and integer powers**, while *"square root and fractional
powers escape it (`√2` is irrational) and belong to the scientific number type, defined when
that mode lands."* Integer powers were already ours; roots were not.

Three ways out were put to the user with the cost of each traced: compose the extended keys
from the existing four operators and ship no roots at all; add `power` and answer roots only
where the answer is rational; or build the scientific number type now and supersede ADR 3.
The user took the middle one. `9 √` is `3`; `2 √` reports that no exact rational answers.
That is a strange calculator to anyone who does not know why, and exactly the right one for
a calculator whose whole premise is exactness — and it is the sharpest argument yet for the
number type that would make it answer.

### 2. Why `power` is binary, and not the `unary` variant ADR 2 reserved

`x²` and `√x` read as one-operand operations, and ADR 2 had a `unary` variant waiting for
exactly that. It was the wrong home. `Operator.apply(left, right)` is binary *by signature*,
and `mapping.Decode` is a single flat struct under `RejectUnknownMembers`; a `unary` body
would have forced the decoder into a two-pass discriminated decode and rewritten two contract
tests, to express something `power` already expresses — `x²` is `x^2`, `√x` is `x^(1/2)`,
`1/x` is `x^-1`. As a binary operator it cost one sealed struct, one `ParseOperator` case and
one enum member, and `decode.go` did not change at all. ADR 10 supplied the other half of the
argument: it had *deliberately* made `%` and `±` chained binary calls, so promoting anything
to `unary` is a supersede rather than an extension.

### 3. What the tripwires were for

Widening the contract first and letting the build fail was the whole method. Regenerating the
client turned `tsc` red in three places at once — the exhaustive `Record<Operator, string>` of
key faces, the `satisfies { [K in ContractCode]: K }` guarding the runtime code list, and an
integer oracle in a test whose switch no longer covered its union — and `go test` red in two
more. Every one of them was a place that had to change, found by the compiler rather than by
reading. The one prediction that missed was pleasant: the plan expected
`TestSpecOperatorsAreAcceptedAndOthersAreNot` to need restructuring because it sends `6 op 3`
and demands 200, and `6 ^ 3` is 216, so it simply passed.

### 4. The plan had the wrong shape for the one-key powers

The plan said `x²` and `√` would *settle*, like `=`. Writing it showed that settling clears
the pending operation, so `5 + 9 √` would have thrown away the `5 +`. The obvious repair —
make them *substitute*, like `%` — was wrong the other way: substitutes are deliberately kept
off the tape, so a standalone `9 √` would have vanished from the history entirely.

Both are right about half of it, because they answer different questions. `%` is a call the
calculator issues on the user's behalf while they build something else; `√` is the thing the
user asked for. So `Awaiting` gained a fourth reason, `transform`: it leaves `pending`
standing exactly as `substitute` does, and reaches the pill and the tape exactly as `settle`
does. `history.afterOutcome` already defined "composed" as *not `substitute`*, so the tape's
existing law bound the new keys the moment its generator learned to produce them.

### 5. A bug the tests could not have found, because they drew the alphabet by hand

The keyboard is a second keypad, and `fromKeystroke` was taught `^` and `r`. Nothing failed.
Both keystroke tests are driven by a hand-written `PAIRED` table, so a keystroke the table
does not mention is a keystroke nothing checks — and typing `^` in **basic** mode reached the
fold and sent a `power` calculation, breaking the one law `mode.test.ts` exists to state.
The fix is a line: the same `admitsKey` predicate that builds the pad now gates the keyboard,
and a keystroke the mode draws no button for is left to the browser. The lesson is about the
test, not the code — a table-driven parity check proves the pairs someone remembered to write
down, and quietly says nothing about the rest.

### 6. The display reservation, measured rather than reasoned

Nothing had ever sat below the clock, so the main display row reserved nothing on its left,
and a long expression truncates leftward into that corner. Padding it clear was the same
device the pill row above already used, and the plan named the cost as a gate: measure
`123456789` and do not ship a truncating display.

It truncated — 326px of digits in a 304px row — so the gate did its job. But the plan's
proposed fix, lowering `sizeFor`'s first threshold from 9 to 8, was too small by three
quarters. Measuring every bucket in a real browser rather than the first one gave 8 / 10 / 13
/ 16 characters where the code assumed 9 / 12 / 17 / 24: **every** threshold was over, and
three of them had been over before this branch touched anything. The buckets are now what
actually fits, and they are commented as measured rather than chosen.

Two things that could have gone wrong did not: the section is 444px tall at a 320px viewport
with no page scroll, so the height defect 014 §6 records is not back; and the five-column
extended pad's smallest key is 46×46px at that width, still above the 44px target the clock
was grown to. Truncation on a 320px phone remains — it predates this branch, since eight
digits at `text-6xl` need 290px and the row was only 248px wide before the reservation — and
is left alone rather than quietly turned into a typography change nobody asked for.

### 7. The transitions were the user's design, not the plan's

The plan offered three options for what a mode change does to the session and the user took
none of them, writing the rule instead: modes only move freely where the alphabet is shared,
so widening always keeps the session, and narrowing keeps it only "if the expression also is
valid in the targeting mode. Otherwise we should prompt the user."

That turned into the load-bearing shape of ADR 13. The alphabets *nest* — and nesting is a
property of one ordered list rather than a claim held between three tables, so no edit can
produce a mode that takes something away from the one below it. Widening is then free by
construction, not by a special case, and there is a `fast-check` property saying so. The one
judgment call left is which operators count as "live": the pending operation, the repeat `=`
would replay, and a calculation in flight — but not `last`, because the pill is a spent record
that nothing can act on, and a mode change clears neither it nor the tape.

Confirming a narrowing dispatches the ordinary `clear` key rather than a new transition. That
was the best thing to fall out of the whole branch: `reduce` returns the `initial` constant,
which is what makes `history.afterKey`'s identity check fire, so the tape marks a mode-driven
clear exactly as it marks AC — with no new domain code and no new law to prove.

### 8. Where the discipline slipped

One commit was made before `make ci` finished, on the strength of a green backend and a
partial frontend run. `tsc` then found a second site of the same change. The commit was local
and unpushed so it was amended rather than followed by a repair commit, but the gate exists
precisely so that judgment is not required, and skipping it saved nothing.

A smaller one: the first integration expectation asserted the tape would read `9 ^ 1/2`. It
reads `9 ^ 0.5`, because the tape renders every operand as the decimal the display would
(ADR 6). The test was wrong, not the code — but it is worth noticing that the constant
exponent behind the `√` key is visible to the user at all, and that it reads as arithmetic
rather than as an implementation detail.

### 9. What the review found that everything above had missed

The branch was green, measured, fuzzed and documented before it was reviewed, and the
review still found three real defects. Two of them are worth keeping as a record of what
"green" is worth.

The first was a **blocker**, and it lived in the gap between two correct-looking things.
`Awaiting` is `Reason & { calculation }`, and the `hold` reason carries a *second*
operator — the one waiting to become pending when the answer lands. `expressible` read
`awaiting.calculation.operator` and never `awaiting.operator`. So `2 + 5 xʸ`, with the
`add` still in flight, looked to the lever like a session holding nothing but `add`: the
switch to basic went through **without asking**, and the answer then installed `power` as
the pending operator on a keypad that draws no power key. The window is real, because the
keypad is disabled while a request is in flight but the mode lever is not. This broke the
one claim ADR 13 calls load-bearing, in the exact place the design was supposed to be
strongest.

Worse, `mode.test.ts` had a test *about* this and could not see it, because that test
re-derived the three clauses of `live()` inline in its own expectation — asserting the
implementation against itself, which is the case `CLAUDE.md` rules out in as many words.
It has been replaced by a property that models what actually happens: build work with the
whole alphabet, pull the lever down part-way through, land any answer that was in flight,
and assert that nothing the narrower mode refuses ever reaches the wire. That property
fails against the old code, which is the only reason to believe it.

The second was the size guard dividing where it should have short-circuited:
`maxResultBits / bits` floors to zero once an operand is longer than the bound, so `x^1`
was **refused** for a large operand that `multiply` accepts — the answer being, exactly,
the operand the boundary had already read. The guard's own comment says an answer may be
about as large as a question; it was refusing an answer that *was* the question.

The third was smaller and entirely mine: the confirmation the lever raises was cleared by
Escape but not by the panel's × button, so it could outlive the session it was asked
about and later offer to clear work it had nothing to do with.

The review also confirmed, with a proof rather than a sample, that the Newton root lands
exactly on the floor and that checking `guess ± 1` would be redundant — and separately
that no `big.Rat` reference escapes into a caller's value. Those were the two things this
record would otherwise have been quietly wrong about.

## Verified

`make ci` green at every commit: `go build`, `gofmt`, `go vet`, the test-only dependency
check, and `go test -count=1` for the backend; the generated client checked against the
contract, `tsc --noEmit`, the test-only dependency check, and Vitest for the frontend. The
fast suite went from 6 files / 54 tests to **7 files / 77 tests**; `make frontend-integration`
from **9 to 14**, all against the stack `compose.yml` serves. `FuzzHandler` ran 2.4M
executions over 90s with no crash, seeded with the exponents the size guard exists to refuse;
the worst measured evaluation — a 60000-digit operand under a fractional exponent — is 10ms,
so the guard bounds time as well as memory. The lever, the confirm, the tap targets and the
display widths were measured in a real browser at 320px and 420px, because jsdom lays nothing
out and every claim in §6 would otherwise have been a guess.
