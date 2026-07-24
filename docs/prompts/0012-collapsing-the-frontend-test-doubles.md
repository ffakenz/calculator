# Prompt History 012 — Collapsing the Frontend's Test Doubles

Date: 2026-07-23

The frontend carried two test-support files, ninety lines under `frontend/test/`, and the
user did not believe either of them earned its place.

> i'm looking at utils from frontend/test and the tests they unblock and i find them
> quite redundant.
>
> correct me if i'm wrong but backend.ts is basically a small calculator -> its basically
> the same code we have in real go backend to test. i prefer frontend runs tests using the
> real backend docker-compose instead. similarly, i dont understand what contract.ts
> unblocks either... we kind of validating the api-spec?
>
> i think ui has to test: the world transition function for the session, how data is
> represented, the event handling + command chaining opperations, mock backend for pure
> tests and having integration tests relying on actual running backend, these would be the
> most valuable tests imo
>
> can we plan around minimizing the unnecessary code in TypeScript while retaining as much
> coverage as possible?

**Outcome:** `frontend/test/` deleted, and the suite settled — after a design review with
the user (§9) — into six files that each prove one thing. 39 tests, 31 fast and 8 in
`frontend/integration/` against the stack `compose.yml` serves. Frontend coverage
**98.5%** of statements, **100%** of functions, the pure core at **99.3%**, the same on
every run. `make ci` needs no docker and takes seconds. A testing-tooling change, not an
architectural one, so the frontend overview, `CLAUDE.md` and the README record it rather
than an ADR — a draft ADR 12 was written and then dropped for that reason.

*Sections 1–8 record the first pass; §9 records the redesign that followed it, and is the
shape that shipped.*

---

### 1. What the two files actually were

The user was right about both, and the reason was the same for each: they stood in for the
authority instead of asking it.

`backend.ts` was an exact-rational calculator — a second implementation of the Go domain's
four operators — and nothing anywhere compared the two. `contract.ts` scraped `pattern:`
and `enum:` values out of `docs/api-spec.yml` with regexes, which is precisely the
*enumeration* strategy ADR 9 had rejected on the backend ("enumeration has a ceiling"),
rebuilt in the language that had no schema validator to reach for. Between them, the
frontend suite had never once spoken to the service it exists to talk to.

Two of the scraper's three uses turned out to be facts the compiler already had.
`Operator` *is* `components['schemas']['Operator']`, so the runtime assertion that a
calculation carried a known operator restated the type. And the error-code set could be
built as `satisfies Record<ErrorCode, ErrorCode>`, which makes `tsc` prove it is exactly
the enum — a compile error where there had been a test.

### 2. The one place the plan was wrong

The plan proposed keeping `backend.ts` and adding a property that the fake and the service
agree, which would have made it a *verified* stand-in. The user pushed back:

> i would remove it and move the tests to the integration, wdyt?

That was the better call, and it came with a refinement the plan had missed: the pure
session properties never needed a calculator, they needed *outcomes*. `fast-check`
generates those, and generated answers reach further than the stand-in ever did — a result
no arithmetic over those keys could produce, a failure arriving in the middle of a chain.

### 3. What replaced the oracle

One property genuinely needed an independent evaluator: *a chain of keys agrees with
left-to-right evaluation*. Against the live service the oracle became native `BigInt` over
whole numbers, five lines, with the generated chain restricted to `+ − ×`. Division cannot
be checked that way without rational arithmetic — the second calculator again — so it is
stated as the law that needs no oracle at all: `(a ÷ b) × b = a`, pressed on the keypad and
carried over the wire.

Deleting the scraper's grammar check outright would have let `parseRational` go vacuous
between integration runs, since three other properties lean on it. It was replaced with a
corruption property in the shape of Go's `TestParseOperandRejectsEverythingElse`, and the
*exact* agreement claim moved to the service.

### 4. Tests that got sharper for losing arithmetic

"Takes one operator between numbers, replacing rather than stacking" had asserted that
`8 + + × 2 =` shows `16`. It now asserts that exactly one calculation reached the port and
that it was `multiply 8 2` — which is the rule it was always about. "Settles on the next
operator" reads the recorded calculation the same way.

### 5. Verification

Each new binding was falsified before being believed. A third member added to the
contract's `ErrorCode` fails `tsc` on `CONTRACT_CODES`. Dropping fractions from
`parseRational`'s grammar fails two integration properties. Pointing the suite at a dead
port fails all four in `port.test.ts`. A deliberately wrong expectation confirmed the
Makefile's `trap` tears the stack down and exits non-zero.

The risk flagged in the plan — whether Vitest's jsdom environment leaves Node's `fetch`
reachable — resolved on the first run, and the suite turned out far cheaper than estimated:
sixteen tests, several of them properties making real HTTP calls, in about 1.4 seconds.

### 6. What the reviewer caught

The reviewer ran mutation testing across both suites and found the change had quietly
weakened three claims. *Percent divides by ten*, *percent inverts its operands* and
*substitute drops the pending operation* were killed by the old fast suite and survived
the new one — proven only under docker, outside the commit gate. They did not belong
there: all three are claims about **which calculation is sent**, expressible from the
`sent` list with no arithmetic at all. Restored as two fast properties, and each mutant
re-run to confirm it dies again.

Four smaller things, each verified rather than assumed:

- `satisfies Record<ContractCode, ContractCode>` pins the key *set*, not key↔value, so
  `{ MALFORMED_INPUT: 'DIVISION_BY_ZERO', … }` compiled clean — which would have made
  `isContractCode` reclassify a real `MALFORMED_INPUT` as `UNREACHABLE`. Confirmed against
  the compiler, then fixed to `satisfies { [K in ContractCode]: K }`, which rejects it.
- `CONTRACT_CODES` had lost its `readonly`, because `Object.values` returns a mutable
  array.
- The integration grammar property counted `UNREACHABLE` as *admitted*, so against a dead
  service every valid operand passed. It now asserts a contract code first.
- A click on a disabled key is swallowed rather than refused, so a sequence that pressed
  one mid-request would fail as a thirty-second timeout with no clue why. `press` now
  refuses it and says so.

### 7. The coverage figure was never stable

The README quoted **98.1%**. Measuring it repeatedly showed why that was hard to check:
the number moved between runs, on the unchanged tree as well as the changed one, because
fast-check reseeds each run and two lines were only *probably* reached — the port
adapter's success branch, whose generator was `fc.string()` and so almost never produced
something that parses as a number, and the `/` keyboard alias, reached only when the
random alias-table property happened to draw it.

Both are now closed by tests rather than by pinning a seed: the adapter generates valid
results as well as junk, and the alias table is walked exhaustively alongside the property
that covers sequences. Six consecutive runs now report the same 98.46%.

### 8. Loose ends closed on the way

`CLAUDE.md` described `make frontend-deps` as "grepping the built bundle"; the Makefile
does the opposite, and says why in a comment — minification erases the names a bundle grep
would look for. Corrected. The `compose up` in the new Makefile target ran before its
`trap` was installed, so a half-finished `up` could leave containers running; it moved
inside.

### 9. The topology, reconsidered

With the first pass green, the user read the suite back file by file and asked the harder
question — not "is each test right?" but "does each test belong where it is?" That
reshaped the whole thing around one line: **the frontend holds no operation logic, so its
tests hold none either.** Every claim moved to the cheapest place that could settle it.

- **Chaining went fully pure.** The one property that seemed to need the live service —
  a chain of keys equals left-to-right evaluation — does not, once you see that the
  arithmetic is on *both* sides: the answers fed into the fold and the expected result.
  It cancels. A trivial integer `+ − ×` oracle both drives the fold and predicts the end,
  and what is left under test is that the fold *carries* each answer into the next
  calculation. That is not the rational domain (no fractions, no parsing, no lowest
  terms), so it is not the second calculator we spent this whole change removing. Two
  operand-swap mutations confirmed it still has teeth. It runs in `session.test.ts`, in
  milliseconds, no docker.
- **`integration/port.test.ts` and `integration/session.test.ts` were deleted as
  redundant.** With chaining pure and the ADR-10 round-trip already implicit in the UI's
  `1 ÷ 3 × 3 = 1`, what remained in `port.test.ts` was the grammar-agreement fuzz — the
  property that had replaced `contract.ts`. The user chose to drop it. So the honest
  ledger: `parseRational`'s grammar is now held by its own properties in `rational.test.ts`
  and exercised by example against the service through the UI, but is **no longer fuzzed
  against the contract**. The strong bindings that remain are the generated types
  (drift-checked, ADR 7) and the backend's own contract tests (ADR 9).
- **The UI test became display-only.** `src/ui/Calculator.test.tsx` keeps the scenarios a
  person watches — the happy path, the error paths, requests in flight, the keyboard —
  against a fake at the port. It no longer re-checks arithmetic (that is `session`, pure,
  and `integration`, real) or typing (that is `entry`). It could not fold into
  `integration` wholesale: the timing and failure cases need a controllable port the real
  service cannot be, and moving the UI out of the fast run would have dropped
  `Calculator`/`Display`/`keyboard` to 0% in `make frontend-cover`. Keeping it fast held
  coverage at 98.46% — the display file still exercises those components without docker.
- **What each remaining file uniquely proves.** `src/domain/session.test.ts` — the fold's
  logic. `src/domain/entry.test.ts` — the typing buffer. `src/domain/rational.test.ts` —
  the operand grammar and decimal rendering. `src/api/calculator.test.ts` — the adapter's
  totality against responses the contract forbids, which only a stubbed `fetch` can
  produce. `src/ui/Calculator.test.tsx` — the display. `frontend/integration/calculator.test.tsx`
  — the real components against the running service, end to end. No file restates another.
