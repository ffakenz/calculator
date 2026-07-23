# Prompt History 011 — Reviewing and Finishing the Frontend

Date: 2026-07-22

[010](0010-the-frontend-bottom-up.md) was written *during* this session, not after it —
the frontend was green, `make ci` gated both halves, and the record was committed at
15:23. Then a review ran, and the user came back with a list of things the calculator
got wrong. This record covers what followed: four real defects in the fold and at the
port, a lockfile that could not install on Linux, and the full-stack topology that had
been the project's last open item.

**Outcome:** 41 tests, up from 33 — 23 beside the pure core and the port, 18 blackbox
through the real components. **98.1%** of frontend statements and **100%** of functions
outside the composition root, the pure core at **99.3%**; the backend at **97.0%** of the
four layers and **83.1%** of the module. `compose.yml` serves both halves behind one
port. `make ci` green.

---

### 1. The review, before the user asked

Nothing prompted it. With 010 committed, the code was handed to the reviewer agent, and
the answer was not "looks good": the fold was dropping a computed operand, the keypad
could strand itself, and the adapter trusted a success it had not parsed. The user's own
list arrived fourteen minutes later and overlapped in exactly one place — delete.

### 2. The user's list

> what's the diff btw OperandString and RationalString?
> why not use RationalString everywhere?
>
> also, can we support keystrokes like nbrs and operands aliases like + - * / =
> 'c' should be used for AC.
>
> also once you commit a nbr and then an operand, you can't remove anymore.
>
> when u delete everything you reach 0, but after that, continue to delete should delete
> the operand and the left too
>
> then when on 0 by default, if i press multiplication or division it just does no work,
> until i press plus/minus and then i flip the operand

Four items, three of them defects. The last is the sharpest: `×` on a fresh display did
nothing, because `operate` carried
`if (showing === 'fresh' && operator !== 'subtract') return quiet(session)` — a special
case written to make a leading minus mean a negative number. It was never needed. Any
operator now takes whatever is showing as its left operand, and a leading `−` is just
the ordinary meaning of `0 − n`. The special case went, and the test that had pinned it
was rewritten to assert the opposite for every operator.

### 3. The question about the two grammars

> question about: OperandString vs RationalString
> shouldn't frontend use OperandString to take input from user but send RationalString to
> backend, so backend results on RationalString and we can always map RationalString into
> OperandString
> to me the frontend calculator hides the backend representation from user so if the user
> wants to reuse a backend representation which is loseless it can still be used as a
> request while the representation is actually showing the truncated decimal
> representation

Asked twice, which is usually a sign the first answer was not clear enough. The design
was already the one described, and the containment is what makes it work:
`RationalString` is `^-?\d+(/[1-9]\d*)?$`, `OperandString` is
`^-?\d+(\.\d+|/[1-9]\d*)?$` — a **strict subset**, which is ADR 10 stated as a regex.
The frontend accepts the wider grammar because that is what a person types; the backend
answers in the narrower one; and every answer is therefore spellable as the next
operand. No code changed. The exchange did surface a real confusion later, in §7.

---

## What the review found

**The dropped computed operand.** `2 + 50 % × 3 =` answered **6** where a calculator
gives **7.5**. `Showing` had one value case covering two situations that must differ, so
`operate` tested "is there an operand?" by asking "is a literal being typed?". After
`2 + 5 0 %` the display held `1/2` but was not `'typing'`, so `×` fell through to the
branch that *replaces the operator* — discarding the 0.5 and evaluating `2 × 3`. The fix
is a type distinction, not a condition: `'value'` split into `'held'` (a left operand
already committed to `pending`, where an operator has nothing to confirm) and
`'answered'` (a right operand a percent or a sign flip produced, where an operator must
confirm with it). A property drives `left + right % × last =` over random operands
against `(left×100 + right) × last ÷ 100`.

**The calculator could be stranded, and answers could vanish.** The keypad disabled every
key while awaiting — AC included — so a request that never returned bricked it until
reload. Underneath that sat the worse bug it was hiding: `quiet()` allocated a fresh
`{ run: 'none' }` per keypress, so any ignored key mid-flight changed the command's
identity, tore down the effect, and discarded the answer in flight. Clear is now always
live and short-circuits the fold; `quiet` returns one shared `NOTHING`, and the reducer
returns the previous state object when the fold ignored the key, so nothing downstream
moves. Two blackbox tests: one resolves a deferred port after intervening keypresses and
requires the answer to still land, one hangs a request forever and requires AC to
recover.

**A success that was not a number.** `{"ok":true,"result":"not a number"}` was accepted,
displayed, and posted straight back as the next operand — because ADR 10 makes the result
the next call's input, a success that does not parse is not a success. The totality
property was **complicit**: it asserted `typeof result === 'string'`, which is precisely
the weak check the adapter made. Both now hold the value to `RationalString` read from
`docs/api-spec.yml` at test runtime.

**Three smaller ones.** `VITE_DISPLAY_DECIMALS=100000000` turned a keypress into a hang,
since rendering is long division costing a step per place — now clamped at 64. An env var
set to the empty string is not nullish, so `??` let `VITE_API_BASE_URL=` defeat the
default rather than fall back to it. And the operand parser defaulted a *mandatory*
capture group to `''`, which `BigInt` reads as zero — an impossible match mapped to a
silently invented number instead of to "not a number".

**Delete became a step back.** Emptying the literal reaches `0`; pressing on unwinds the
pending operator and puts the left operand back; with nothing pending it returns to
`initial`. A property asserts that 60 backspaces after any ≤40 random keys land exactly
on `initial`.

**The keyboard is a second keypad.** Digits, `+ - * /`, `=`/Enter, `c`/Escape for AC,
Backspace, `%`, `n` — and a modifier means the keystroke belongs to the browser, so `c`
clears but `⌘C` copies.

## A check that could pass for the wrong reason

`make frontend-deps` grepped the built bundle for `fast-check`. Minification erases the
package names it was looking for, so it could pass vacuously — the frontend's half of
ADR 9's condition was not actually being enforced. It now greps the sources for imports
and closes both routes in: a production module importing a test-only package directly,
or importing the test support that does. Since it no longer needs a bundle, `make ci`
stopped building one, and the GitHub workflow gained an explicit `make frontend-build`.

## 4. Coverage, read rather than reported

> how do i see the frotend coverage report?

Answering it exposed `keyboard.ts` at **55.6%** — the alias table and the modifier guard
were untested, and the obvious fix, a test enumerating the map, would restate the code
instead of constraining it.

> yes

So the two keypads were put side by side instead: the same random key sequence is run
once by clicking and once by typing, in freshly rendered calculators, and the two must
end in the same place. Every alias is then covered by being another route to a key whose
click behaviour is already pinned. 55.6% → 98%.

## 5. Types the compiler was not checking

> i see a few unknown types in frontend.
> do you think we can type them?

> i see some unknown in calculator.ts and some useage of vars that could be avoided

Two different findings under one heading. The ten digits were written out in three places
with nothing tying them together, and bridging that gap took two unchecked casts —
`String.includes` establishes membership at runtime but proves nothing to the compiler,
so `event.key as Digit` was *asserting* what the check had already established. `Digit`
is now read off the list of digits and `isDigit` proves membership where the casts used
to assert it.

In the adapter, `isContractCode` claimed `value is ErrorCode` — but `ErrorCode` carries
`UNREACHABLE`, the client's own code, which never arrives on the wire and which the check
can never establish. Narrowed to the contract's two codes; the redundant `typeof` guard
beside it and a dead import went with it.

The three remaining `unknown`s **stayed**, and that is the point: they are the distrust
boundary. Generated types are erased at runtime, and trusting them is exactly what let a
`500` with an empty body through.

## 6. The same question, pointed at Go

> I useage of vars in go, which i wonder if could be avoided

The four arithmetic methods each declared a `big.Rat` to write into while the parse path
beside them used `new(big.Rat)` — two spellings of one idea in one file, and the parse
path cannot use the other, since `SetString` returns two values. The named variables were
each written once and read once. Consistency, not performance; the commit message claims
escape analysis and inlining are unchanged, which is a claim the diff does not itself
demonstrate.

## 7. Two regexes that look like a discrepancy

> i see var operandGrammar and const operandGrammar, why are they different?

A fair reading of a real oddity. The Go and TypeScript expressions differ in their
capture groups, and the answer is that they capture only what each consumes: the backend
hands a decimal to `big.Rat` whole, while the frontend builds the value from the parts.
The *language* is identical and is the contract's on both sides, held there by properties
that read `api-spec.yml` at test runtime. Each comment now points at the other — the
cheapest fix for something that reads as drift and is not.

## 8. The last open item

> lets address "the full-stack Docker topology"

The frontend image builds the bundle and serves it from unprivileged nginx, which proxies
`/api` to the service; `compose.yml` publishes only that, so the service is not reachable
from outside the network.

**The relative base URL is the load-bearing decision.** Vite inlines `import.meta.env` at
build time, so publishing the service separately would bake a hostname into the bundle
and tie the image to one deployment. Asking for `/api/v1` and letting nginx decide where
that goes makes one image run behind any host — and collapses two origins into one, so
CORS is not involved and the README's `curl` examples work against the composed stack
unchanged. An unknown path is a `404` rather than an SPA fallback: one view, no
client-side routes, so a stray path is a mistake, answered the way the service answers
one. Neither container has a health check — `scratch` has no shell to run one in, and the
service exposes nothing that is not a calculation.

**The build found a bug that had nothing to do with Docker.** `npm ci` failed with
`EUSAGE` inside the image, because npm records a platform variant's transitive
dependencies only where that variant is installed — a lockfile written on macOS omits
what `oxide-wasm32-wasi` needs. It would have failed for every contributor on Linux and
for CI on ubuntu next; the container merely got there first. Regenerated inside
`node:22-alpine`, with the command and the reason recorded in the frontend overview so
the next person does not regenerate it back.

## 9. Closing

> sign is unlocked -> commit
> then save the session in docs/prompts
> finally merge feat/frontend branch onto main

Signing had blocked commits twice during the session — `commit.gpgsign` is set, and
pinentry cannot prompt in an agent's shell, so the work batched up behind
`done - commit` and `commits are unblocked` rather than landing as it was written. The
Docker commits landed; then the session hit an auth interruption and ended, and this
instruction was re-issued in a fresh one, where the same signing problem recurred and was
diagnosed properly: the key is valid until 2027, but gpg-agent's 600-second cache had
expired and the installed pinentry is the curses build, which needs a TTY the agent's
shell does not have. Raised rather than worked around — bypassing a signing policy is not
a call to make on someone's behalf — and the cache was primed from a real terminal.

## Verified

`make ci` green for both halves. Frontend coverage measured, not quoted: 98.07% of
statements, 100% of functions, 41 tests in 5 files. Backend measured at 97.0% of the four
layers and 83.1% of the module — **both figures had drifted in the README**, which still
claimed 97.1% and 83.6%, because the Go refactor in §6 removed four statements after the
last correction. Fixed here. The three uncovered statements in the layers are the same
three, all deliberate guards.
