# Prompt History 013 — The Expression Display

Date: 2026-07-25

The user opened the calculator that [011](0011-reviewing-and-finishing-the-frontend.md)
and [012](0012-collapsing-the-frontend-test-doubles.md) had left green, typed a
calculation, and found the display telling the truth about the wrong thing, twice over.
`330`, `×`, `1.16` put `1.16` — the bare literal — in the big display, while the line
above it, built from `pending` and `repeat`, read the whole `330 × 1.16` underneath: the
operand doubled, once alone and once again inside the expression sitting right above it.
Once `=` submitted the calculation, the big display settled on `382.8` and the line above
kept `330 × 1.16 =` — a trailing equals sign no physical calculator shows and no phone's
does either. The instruction was exactly that comparison: give it the behaviour a MacBook
or an iPhone gives, and never render `=` anywhere.

**Outcome:** the main display now holds the whole expression as it is built — `330`,
`330 ×`, `330 × 1.16` — collapsing to the result only once one is submitted; a grey pill
above it holds only the last calculation the user actually composed, `left operator
right`, with no `=` anywhere. Six commits carried it: `Awaiting` learning what it sent,
`Session.last` added alongside `repeat` rather than instead of it, `Display.tsx`
rewritten around the two of them, a duplicated predicate consolidated on review, three
integration cases brought to the new semantics, and the conventions and ADR 11 corrected
to describe it. `make ci` green throughout — 5 files, 35 tests in the fast suite — and
`make frontend-integration` green at 8.

---

### 1. What "submit" turned out to mean

The first reading of the instruction kept the shape already shipped and tried to make
the two lines agree better — the big display would hold the operand, and the line above
would be demoted to a reminder rather than a second source of truth. It would have fixed
nothing: the doubling was never a question of which line read what, it was that the
wrong thing sat in each of them.

The correction turned on one sentence of the user's:

> once you submit an operation the operation is shown on a bulb

The first pass read *submit* as *press an operator key*, which the domain already rules
out: pressing `×` right after typing `330` sends nothing to the service, because there is
no right operand yet to make a `Calculation` from — `operate` just freezes `330` as
`pending.left` and moves on. What actually gets *submitted* — sent to the service and
answered — is a complete operation, and that only happens when an operator confirms one
already pending (chaining) or when equals settles one. Read that way, the bulb is not
tied to a keystroke at all; it is tied to the moment a real calculation leaves the
keypad, which is exactly what `hold` and `settle` mark and `substitute` does not. The
main display, meanwhile, is not a number most of the time at all — it is the expression
under construction, `330`, then `330 ×`, then `330 × 1.16`, collapsing to a bare result
only once one has actually been submitted.

### 2. `Awaiting` learns what it sent

`Awaiting` recorded why a result was wanted — `hold`, `settle`, `substitute` — but never
what had been asked for, and `Session.last` cannot exist without that: an answer has to
carry its own question back with it. The reason was pulled into its own type (`Reason`)
and `Awaiting` became `Reason & { calculation: Calculation }`, rather than the more
obvious `Omit<Awaiting, 'calculation'>` — `Omit` resolves `keyof` on a union to the keys
every member shares, so it would have collapsed all three variants into one and quietly
dropped `hold`'s `operator` along with it. Splitting the reason out instead keeps
TypeScript's own distribution rule working: `(A | B | C) & D` normalises to
`(A & D) | (B & D) | (C & D)`, so a `switch` on `awaiting.then` still narrows and
`awaiting.operator` is still reachable in the `hold` branch. The four existing call
sites — the percent case, `operate`, `settle`, `negate` — needed no change at all, since
each was already constructing a `Reason` value.

### 3. `last`, and why it is not `repeat`

`Session.last` is the last calculation the user *composed*: set when a `hold` or a
`settle` lands, left untouched on a `substitute`. It is its own field rather than a
second reading of `repeat`, because the two answer different questions, and a chained
operator has to answer them differently — pressing `×` to confirm `5 + 3` sets `last` to
that calculation for the pill to show, but must leave `repeat` alone, since `repeat`
stays reserved for whatever equals last settled and would replay on a second press.
`repeat` and `last` agree once an equals has landed and diverge on a chained operator;
percent and sign-flip, being the calculator's own arithmetic issued on the user's behalf
rather than the user's, set neither.

### 4. The rewrite

`Display.tsx` was rewritten around the two rules those types now make possible, rather
than patched: `displayOf` renders the expression-or-result the main button shows, and
`previousOf` renders the grey pill, reading `Session.last` instead of the old
`repeat`-plus-trailing-equals. `displayOf` leans on `isOperand` — the same predicate
`session.ts` already used to decide whether what is showing can confirm a pending
operation — to know when to append the second half of an expression at all, which is
what stops `330 ×` from reading `330 × 330` in the instant an operator freezes it. The
two nodes' accessible names were renamed with them, `value` and `expression` becoming
`display` and `previous`: the big node had stopped being a bare value most of the time,
and its old name had stopped being true.

A review caught that `Display.tsx` had grown its own copy of `isOperand`, byte-identical
to the one already in `session.ts`, rather than importing it — one rule, two
definitions, nothing but attention keeping them in step. That became its own small
commit: the domain's version exported, the display's deleted, both files shorter for it.

### 5. The tests

Three of the integration suite's eight cases had asserted the old model; the other five
assert a result only once nothing is left pending, so the new render satisfies them
exactly as the old one did, and none of the five needed touching. The one easiest to
miss was the percent case, because it reads as an assertion about a result: it checks
the display *before* its equals, with `200 ×` still pending, so what settles there now is
`200 × 0.1` rather than the bare `0.1` the old expectation asked for. The other two make
the new story explicit end to end — chaining an operator turns `5 + 3` into `8 ×`, with
`5 + 3` lifted into the pill, and the full build — `330`, then `330 ×`, then
`330 × 1.16` — collapses to `382.8` on submit with `330 × 1.16` left behind above it.

### 6. Deferred: a session history

A second idea came up alongside this one and was deliberately not built here: a clock
icon opening a scrollable tape of everything the calculator has computed, surviving AC
rather than being erased by it, with a dotted line marking each place the user cleared.
It is real scope in its own right, not a footnote to this change, and it went onto its
own branch to land after this one rather than growing this one past what it was actually
about.

## Verified

`make ci` green — 5 files, 35 tests in the fast suite, four more than
[012](0012-collapsing-the-frontend-test-doubles.md) left: two new cases covering
`Session.last`, and a net two gained when one display test became three.
`make frontend-integration` green at 8, three of them reading the corrected semantics.
The gap this left in `CLAUDE.md` — "the exact fraction is one tap away" without saying
the tap does nothing until a result is showing — was closed alongside this record rather
than carried forward.
