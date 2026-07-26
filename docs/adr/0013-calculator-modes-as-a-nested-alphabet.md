# 13. Calculator Modes as a Nested Alphabet

## Status

Accepted

## Motivation

The brief listed exponentiation, square root and percentage as optional, and ADR 2
deferred them structurally rather than shipping a calculator that half-supported them.
They are still wanted. Adding them to the one keypad would make the basic calculator
worse — more keys to scan for the person who only wants `12 × 7` — and would quietly
abandon the basic-calculator product ADR 2 chose to build first. A calculator that can
be *both* needs a way to say which one it is right now.

The alternative was three calculators: a mode each with its own session, swapped
wholesale. That triples the state, and worse, it throws away work at exactly the moment
the user reached for a bigger tool — the natural gesture is to be part-way through a
sum, want a square root, and go get one. A mode change should cost nothing in the
direction people actually travel.

## Decision

- `Mode` is a three-variant union — `basic`, `extended`, `scientific` — whose key
  alphabets **nest**: every key basic offers, extended offers; every key extended
  offers, scientific offers. Nesting is the load-bearing property, not a coincidence of
  today's key sets: it is what makes widening free and narrowing the only direction
  that can ever cost anything.
- Mode lives **outside** `Session`, beside the panel state in the component. It is a
  lens over which keys are reachable, not a term in the fold — `reduce` never sees a
  mode and stays exactly as total as it was (ADR 11). A mode in `Session` would enter
  both of the equalities ADR 12 protected, and weaken them the same way a tape inside
  `Session` would have.
- Widening keeps the session, always and silently. Narrowing keeps it only when the
  session is **expressible** in the target mode: every operator the session could still
  act on belongs to the target's alphabet. `expressible` reads the session's *live*
  operators — the pending operation, the repeat that `=` would replay, and any
  calculation in flight. It deliberately does not read `last`. The pill is a spent
  record, like the tape, and a mode change clears neither.
- A narrowing that is not expressible is the user's decision, not ours: the lever
  travels, then asks — cancel and spring back, or clear and switch. Clearing dispatches
  the **existing** `clear` key rather than a new transition, so the session returns to
  `initial` down the path AC already takes and `history.afterKey`'s identity check drops
  the tape mark on its own.
- Scientific is named, rendered, and not selectable until its parser exists — ADR 2's
  device (name the variant, ship it later) applied to the keypad instead of the wire.
  The union is complete so `keypadFor` is total and the seam is real, but nothing
  unreachable ships behind the third stop.

## Consequences

- The direction people actually travel — reaching for a bigger tool mid-sum — never
  interrupts, because a wider alphabet cannot invalidate anything already typed.
- `Session` is untouched, so both of ADR 12's `initial` equalities and the reducer's
  no-op guard hold exactly as strongly as before, without being re-examined.
- Confirmed clearing costs no new domain code and no new history law: reusing the
  `clear` key means the tape records a mode-driven clear as `cleared`, which is what it
  is.
- Mode gets its own laws under `fast-check`: the alphabets nest, widening is always
  expressible, `initial` is expressible in every mode — so clearing always makes a
  switch legal — and `expressible` is total over every session `reduce` can reach.
- The cost of `expressible` ignoring `last` is that the pill can spell an operator the
  current mode no longer offers, right after narrowing. That is deliberate and it
  matches the tape, which keeps extended calculations a basic keypad could not compose
  again; the alternative was prompting to clear over a record that nothing can act on.
- The keypad's column count now varies by mode, so `Keypad` derives its grid from the
  layout rather than declaring it. A pad's labels must stay unique within a mode,
  because they are both the React key and the accessible name.
- Two overlays now exist over the calculator. They are modelled as one union rather than
  two booleans, so "history and mode both open" is unrepresentable instead of merely
  avoided.
