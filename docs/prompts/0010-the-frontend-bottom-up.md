# Prompt History 010 — The Frontend, Bottom-Up

Date: 2026-07-22

Nine ADRs, a contract and a running backend described a SPA nobody had written. This
session wrote it — `frontend/` from empty directory to a working calculator — bottom-up
under TDD, with the same testing rule the backend was built under: **a test earns its
place by proving something**, so only properties and blackbox behaviour survive.

**Outcome:** a Vite + React + TypeScript SPA whose interesting part is a pure key-fold
([ADR 11](../adr/0011-the-calculator-session-as-a-pure-key-fold.md)) — `src/domain`
imports neither React nor `fetch`, `reduce(session, key)` returns the calculation to
send rather than sending it, and the React layer is that fold plus one effect. 33 tests
at the point this record was written: properties over `fast-check` reading their oracle
from [`api-spec.yml`](../api-spec.yml) at test runtime, and blackbox tests driving the
real components against an exact-rational stand-in for the service. `make ci` now gates
both halves.

The review that followed found the fold answering `2 + 50 % × 3 =` with 6, and the work
continued from there — [011](0011-reviewing-and-finishing-the-frontend.md) records it,
and holds the final figures.

**The session also changed the backend**, because designing the chain found a hole in
the contract. Results crossed as exact rationals while operands admitted only decimals,
so `1 ÷ 3` answered `"1/3"` — a string the next request could not legally carry.
Chaining was not closed. Widening the operand grammar
([ADR 10](../adr/0010-every-result-is-a-valid-operand.md)) closed it, and `1 ÷ 3 × 3`
now returns `1` rather than `0.999999999999`.

---

### 1. Build the frontend, bottom-up, and keep only tests that prove things
> your goal in this session is to scaffold + implement frontend (bottom-up) inside
> frontend/ folder. use tdd to develop but once you get to a green commit, follow-up
> with a refactor if needed, or to prune tests so to only keep those that are define as
> proofs or properties.
> for that would be great to use a testing library such as quickcheck for haskell to
> write down properties as we go
>
> so for instance, we need properties about core pure functionality, such as valid
> expersions, valid inputs, validate response. do not keep those test that proof data
> structure, config, parsing responses, etc.
> only blackbox tests + pure tests should survive (no playwrite for the time being)
> make sure the backend client is generated in typescript and maintained inside
> frontend/

The same instruction that built the backend, pointed at the other half. `fast-check` is
TypeScript's QuickCheck; it entered the approved set as a **test-only** dependency,
recorded in ADR 11 and held out of what ships by `make frontend-deps`, which greps the
built bundle — the counterpart of `make backend-deps`.

### 2. The UX is a physical calculator
> Ship the physical-calculator experience: the client chains `a op b` calls and the
> backend evaluates one operation at a time.
>
> * The initial operator determines the leading sign. Default: `0`. Only the minus (`-`)
>   operator is allowed.
> * The same operator cannot be selected twice.
> * If an operator is selected while another operator is already the trailing operator,
>   replace the existing one.
> * Deleting characters until the end resets the value to `0`.
> - there cannot be two operators selected sequentially, they must be interleaved btw
>   numbers.
>
> current "mode" should only allow to build binary operations, meaning that when the
> user builds a binary expresion it will confirm to get the result simply by pressing a
> new operator (not just the equal sign) also the last result should be used and the
> latest displayed, which will be carried as part of next call.
>
> also important to note that we must accept to build decimal numbers but a nmber with
> multiple decimal pointers are forbidden adn should be capteured
>
> finally, as a summary, the UX i expect is the same used by the calculator i have in my
> macOS. [mockup attached]

These rules are what made the frontend a state machine rather than a form, and what made
ADR 11 worth writing. Three of them collapse into one: replacing the trailing operator
*is* what makes "the same operator twice" and "two operators in a row" mean one
operator.

### 3. Frontend only — and the mockup keys that exercise error handling
> this task is solely focused on frontend, you must not implement anything unsupported
> by backend, yet we still want to display all operands from mockup even though they
> current unsupported by backend. This should serve as a mean to test error handling

Asked whether `%` and `±` should be a typed local failure, a deliberate 400, or sugar
over supported operations, the user rejected the premise:

> note '%' is not unary. the expresion is like: 200 x 10% = 20. we must assign a proper.

Correct — `%` is a postfix modifier on the operand being typed, and `200 × 10 % = 20` is
`10 ÷ 100` then `200 × 0.1`. Working that example end to end is what surfaced the
contract hole: the first call answers `"1/10"`, and the second call could not carry it.

### 4. The contract hole, and how to close it
Presented with three ways out — refuse to chain from a non-terminating result, carry a
truncation and give up exactness mid-chain, or widen the operand grammar — the user took
the third, which meant a backend change inside a frontend session:

> i like this support to chain of requests/responses to binary ops

So `%` and `±` became ordinary chained binary calls (`x ÷ 100`, `0 − x`), and the
frontend needs no local arithmetic and no escape from the generated types. `±` while a
literal is still being typed stays an edit — it has to be, or the digits after it could
not be typed.

---

## What the properties found

**The octal fraction.** Widening the grammar to `^-?\d+(\.\d+|/[1-9]\d*)?$` made
`TestParseOperandAcceptsTheOperandGrammar` fail on `08/190`. `big.Rat.SetString` honours
base prefixes *inside a fraction*: it rejects `08/190` as a bad octal digit, and — far
worse — reads `"010/2"` as **4** where the contract says **5**, and `"1/010"` as `1/8`.
A silent wrong answer, not a rejection. The fraction form is now built from two base-10
`big.Int`s, and a new property pins the meaning: a fraction operand is its numerator over
its denominator, whatever the leading zeros.

**The adapter was not total.** The port's totality property answered a `500` with `{}`.
`openapi-fetch` handed that back as the error body, the code read `body.error` — which is
`undefined` — and the caller got an `Outcome` whose `error` did not exist. Generated
types describe what the contract *promises*, not what *arrived*; the boundary now parses
the answer instead of trusting it, which is the frontend's version of the backend's
strict decode.

**Two laws with exceptions.** Backspace undoes a digit — except onto a bare `-0`, because
deleting the last character clears the sign, which is the reset rule the user specified.
And an answer can land on a session that has already moved on, since nothing orders a
keypress against a request in flight; `applyOutcome` ignores it, and a property says so.

**Three mutations, three properties.** Making an operator always commit, chaining with
the operands swapped, and allowing any leading operator each broke exactly the property
that should have caught it. Narrowing `OperandString`'s pattern in the spec broke the
frontend's grammar property, confirming the contract oracle is live on this side too.

## Two mistakes worth recording

**A `git reset --hard` after a failed probe.** The user's GPG key had expired that week,
so commits failed. A probe commit chained with `&& git reset --hard HEAD~1` — but the
failing `git commit | head` still exited 0, so the reset ran and discarded every
uncommitted change. Recovery was possible only because the probe had itself committed
the staged ADRs. Everything else was re-applied by hand. The lesson is narrow and sharp:
never chain a destructive reset behind a command whose exit status has been laundered
through a pipe.

**A case-insensitive filesystem.** `keypad.ts` and `Keypad.tsx` are the same file on
macOS, so the component imported itself and React rendered `undefined`. Renamed to
`layout.ts`.

## Verified

`make ci` green for both halves. The backend fuzzed clean over 3.1M executions of
`FuzzParseOperand`. The app driven in a real browser against the real backend:
`330 × 1.16 = 382.8` (the mockup's own example), `1 ÷ 3` then `× 3 =` returning exactly
`1`, the fraction toggle showing `1/3`, and `1 ÷ 0` reporting division by zero and
recovering on AC. Two display defects found only by looking at it — a clipped
twelve-place result and an error line that pushed the keypad down — were fixed.
