# 11. The Calculator Session as a Pure Key-Fold

## Status

Accepted

## Motivation

The backend evaluates one operation per request (ADR 2) and remembers nothing between
them (ADR 8). A calculator, meanwhile, is a machine with memory: `330 × 1.16 =` is not
one question but a sequence of keypresses that assembles two operands and an operator,
sends them, and holds the answer for whatever comes next. Somebody has to be that
machine, and by ADR 2 it is the client.

That makes the interesting part of the frontend a **state machine**, not a form. Its
rules are the ones a physical calculator has and nobody writes down: an operator both
confirms the pending calculation and starts the next one, so `=` is never required;
pressing two operators in a row means the second one, not two operations; the first
operator takes the zero on the display as its left operand, which is the whole of why a
leading minus makes a number negative; deleting the last character returns to zero
rather than to nothing, and deleting past that unwinds the calculation being built.

The obvious place to put such a machine is inside the component that draws it, with the
HTTP call in the same handler as the keypress. That is also the place where none of it
can be proven: the rules become reachable only through a rendered DOM and a stubbed
network, so the things worth checking — that the machine is total, that it never sends
the endpoint something the contract forbids, that a chain of keys evaluates left to
right exactly — get tested, if at all, one example at a time.

## Decision

- The calculator is a **pure fold over keypresses**. `reduce(session, key)` takes the
  session and one key of a closed alphabet and returns the next session. It is total:
  every key has an answer in every state, and the compiler checks that the alphabet is
  covered.
- **Effects are described, not performed.** The fold also returns a `Command` — either
  nothing, or the calculation to evaluate. Running it belongs to the edge; folding the
  answer back is a second pure function, `applyOutcome`. Nothing in the domain imports
  React or `fetch`.
- **The React layer is the fold plus one effect.** A reducer dispatches keys through
  `reduce`, an effect runs whatever `Command` comes back through the port, and the
  outcome is dispatched back in. The components render the session and nothing else.
- **The port is the seam.** `Calculator = (calculation) => Promise<Outcome>` is the only
  thing that talks to the backend, and the blackbox tests drive the real components
  through it — a fake at the port, not a hook cut into the components for testing. What
  sits behind the port in a given test is a tooling choice, not an architectural one; the
  [frontend overview](../../frontend/docs/architecture.md) has the current split.
- **The properties are the point.** Because the machine is pure and total, the whole of
  its behaviour is reachable from a list of keys, and the claims worth making are
  properties rather than examples: any key sequence leaves a valid session; every
  calculation sent is one the contract admits; AC is absorbing; two operators in a row
  commit at most one calculation; a chain of keys agrees with left-to-right evaluation
  done independently. This needs generators and shrinking, which the TypeScript standard
  library does not have, so **`fast-check`** joins the frontend's approved set as a
  **test-only** dependency — the counterpart of ADR 9's `kin-openapi`, held to the same
  condition: it must never reach what ships, and `make frontend-deps` checks the source
  rather than trusting the claim.

## Consequences

- The rules that make a calculator feel right are stated once, in one file, and are
  read without a browser. A disagreement about what a keypress should do is settled by
  reading `reduce`, not by clicking.
- Properties found what examples would not have: that the operand a fresh sign-toggle
  produces cannot be un-typed back to, and that an answer can land on a session which
  has already moved on. Both are now stated as laws with their exceptions written down.
- The asynchrony is contained. `reduce` is synchronous and cannot await; the only thing
  that can be in flight is the single `Command` the edge is running, and the session
  says so, so the keypad has an honest disabled state and AC always answers.
- The domain is testable without the DOM, and the DOM tests can therefore be few and
  behavioural — one per rule a person would recognise, not one per branch.
- The fold has to name what a result is *for* — hold the new operator, settle the
  chain, or just replace what is showing — because the answer arrives after the key
  that caused it. This is the cost of describing effects rather than awaiting them, and
  it is the same bookkeeping an `await` would hide.
- A second dependency now exists that must be kept out of production. The check is
  mechanical, but it is a standing obligation rather than a one-time argument.
- The session remembers the last calculation the user *composed* (`last`), distinct from
  the one a second equals replays (`repeat`): an operator confirming a pending operation
  sets the first and not the second. The percent and sign-flip calls the calculator issues
  on the user's behalf set neither.
