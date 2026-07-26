# Prompt History 014 — The Session History Panel

Date: 2026-07-25

[013](0013-the-expression-display.md) closed by deliberately not building something: a
clock icon opening a scrollable tape of everything the calculator has computed, dotted
lines marking where the user cleared, sent onto its own branch rather than growing that
change past what it was actually about. This record is that branch, `feat/session-history`:
a seven-task plan carried out task by task behind a controller that re-verified every claim
against raw command output and a reviewer that ran after every task, with the user brought
in once, mid-plan, to rule on a defect the plan had not noticed in itself.

**Outcome:** a clock button in the calculator's top-left opens a `role="dialog"` panel over
the keypad — oldest entry first, each one the expression above its result or its error, a
dashed `cleared` rule wherever AC or a delete unwound something. The tape is
`src/domain/history.ts`, a second pure fold stepped beside `session` in `Calculator`'s
reducer rather than held inside it, so `Session`'s two proofs — that AC and enough deletes
return it to `initial` — stay exactly as strong as they were before it existed. Recorded as
[ADR 12](../adr/0012-session-history-beside-the-session.md). Seven commits carried out the
plan itself: the module and its laws (two, the second closing a gap a review found), folding
it into the reducer, the panel, a focus trap the plan never asked for, gating the keyboard
behind it, and proving the tape against the real service. Thirteen commits touch code in
all, tests and documentation aside — the rest hardening the tape's own behaviour, a height
regression a phone-sized viewport turned up and its fix, two requests from the user, and a
review's own two findings once the branch looked finished (below). `make ci` green
throughout, ending at 6 files, 54 tests in the fast suite, up from the 39 this branch was
cut from; `make frontend-integration` green at 9, up from 8.

---

### 1. A plan that failed its own first test

Task 1 wrote `src/domain/history.ts` and its properties test-first, both taken verbatim
from the plan. Step 5 was supposed to turn every test green; instead two failed:

```
FAIL  history.test.ts > marks a delete that unwinds an operator, but not one inside a literal
AssertionError: expected [] to deeply equal [ 'mark' ]
```

`record`'s own first test asserts a mark never leads the tape — recording one onto an empty
history is a no-op — and the two failing tests each drove a key sequence that never composed
a calculation before the mark-worthy delete, so the tape was still empty when the mark tried
to land and `record` correctly swallowed it. Module and test file were byte-diffed against
the plan's fenced code blocks first, to rule out a transcription slip; both matched exactly.
The contradiction was the plan's own — a correct law, and two tests that never gave it
anything to separate.

Rather than pick a side itself, the implementer stopped and reported it, exactly as
instructed when something in the plan looks wrong. The ruling that came back:

> **Option A. `history.ts` is CORRECT AS WRITTEN — do not change one character of it.** The
> two failing *tests* are wrong: they press only digits and backspaces, so the tape is
> still empty when the mark fires and `record` correctly swallows it. The fix is to give
> the tape something to lead with, by prefixing each sequence with a completed calculation.

Only the two test sequences changed, each gaining a leading `1 + 2 =` — which is what real
use looks like anyway, since nobody delete-unwinds an empty tape in isolation. `history.ts`
was re-diffed against the plan afterward and is still byte-for-byte what it started as. A
review found one more gap before the task closed: nothing pinned `afterOutcome`'s `failure`
branch specifically, so a collapsed ternary that mislabeled a failure as a `calculation`
would have type-checked and passed every other test in the file. One test now pins the whole
failure entry; mutation-testing it — applying that exact collapse to a throwaway copy —
confirmed it is the one test in the file that catches it.

### 2. A warning that did not hold up

Task 2 stepped the tape beside the session in `Calculator`'s reducer. The plan carried a
named risk here: the component's identity shortcut, which hands back the previous render
state whenever a keypress changed nothing worth rendering, would supposedly drop a mark
silently unless the guard also compared history. Re-deriving it independently before
touching the code turned that warning up false: if the session reference coming out is
unchanged, `afterKey` is already forced to hand back the same history reference, so there
was never a route by which a mark could go missing here.

The guard's third clause was kept anyway — not because it closed a gap that existed, but
because the first clause had always implied the second (every `reduce` path that preserves
the session reference also leaves the command at the shared `NOTHING` singleton), so the
check was already "every field the returned state is made of" before history joined it.
Dropping the third clause would have made it check two of three instead — an asymmetry, not
a simplification — and the redundancy only holds because of `afterKey`'s internals, which
are not fixed by a contract of their own.

The same task surfaced a smaller, real constraint: `tsc --noEmit` rejects an unread `history`
pulled out of `useReducer`'s destructuring under this project's `noUnusedLocals`, so the
variable stays out of the destructuring until Task 3 has something to render it with — the
state object carries it regardless of what the component names.

### 3. What jsdom cannot see

Task 3 rendered the panel — a `role="dialog"` over the keypad, `aria-modal="true"`, scrolled
to the newest entry, a dashed `cleared` rule for every mark. Its own gate passed clean, and
the implementer drove the real app with Playwright beyond what the gate asked for, which is
how two things no jsdom test would ever have caught turned up. One was already the next
task's job: the window keydown listener was not gated on the panel being open at all, so any
recognized key, not just Escape, still reached the hidden session underneath it. The other
was nowhere in the plan: `aria-modal` is declarative only, nothing was trapping focus, and
`fromKeystroke` has no case for Space, so nothing ever called `preventDefault` on it — while
the keypad leaves every key enabled outside a request in flight, exactly the state it is in
while the panel sits over it. A keyboard user tabbing from the clock button reached the
invisible keypad before the panel's own close button, and Tab, Tab, … Space landed on and
activated a key the user could not see.

The obvious fix — a native `<dialog>` with `showModal()` — would have been the wrong one to
ship: this project's jsdom is 29.1.1, where `HTMLDialogElement.prototype.showModal` does not
exist, so every panel test and Task 4's would have broken on a method the test environment
cannot provide. `inert` on the calculator's chrome while the panel is open, plus moving focus
to the close button on open and back to the clock on close, does the same job without it —
confirmed afterward in a real browser: three Tabs forward and two Shift+Tabs back from the
close button never land on a keypad button.

### 4. Gating the keypad behind the panel

Task 4 gated the whole keydown handler on whether the panel was showing, rather than
special-casing Escape alone, and listed `showing` in the effect's own dependency array so
the closure cannot go stale silently — there is no ESLint in this project to flag a missing
dependency, only a test that would catch the bug if it slipped back in. Driven against the
real stack: a digit typed behind the open panel is blocked, `=` fires no request and appends
nothing to the tape, the first Escape closes the panel leaving `3` untouched on the display,
and the second clears it to `0`, same as it always did. One path was noticed and left alone
on purpose: with focus already on the close button, Enter activates it natively, which looks
like it might be reaching `equals` by another route but is not — the listener returns
without `preventDefault` for anything but Escape, so the browser's own button semantics
close the panel and never touch the session underneath.

### 5. Proving it, and recording the decision

Task 5 added one integration case against the real service: `12 + 8 =` settles to `20`, a
clear, then `3 × 4 =` settles to `12`, and the panel opened afterward reads back `12 + 8`
above `3 × 4` with the dashed `cleared` rule between them — the request/settle discipline
traced key by key to confirm nothing presses while a request is in flight. Task 6 wrote
[ADR 12](../adr/0012-session-history-beside-the-session.md): history stays a second module
beside `session` rather than a field inside it, because `Session` already carries two
proofs — AC to `initial`, and enough deletes to `initial` — that compare the whole session
by equality, and a growing tape held inside it would have weakened both from "equals
`initial`" to "equals `initial`, except for the history."

### 6. What kept surfacing once the branch looked done

Driving the finished panel against a phone-sized viewport turned up a regression the fast
suite had no way to see: the clock, added inline beside the display, had grown the whole
section to 676px against `main`'s 632px at a 667px-tall viewport — enough to push the page
into a vertical scroll a calculator has no business causing. Taking the clock out of its own
flow row and positioning it absolutely over the top-left corner put the section back to
632px, since an element taken out of flow no longer contributes to the height of anything it
sits over.

Two requests came from the user mid-run, neither in the plan: draw the clock as a
hand-written monochrome stroke SVG rather than the emoji standing in for it, and let the
panel slide open and closed instead of appearing and disappearing outright. The second
changed how the panel exists more than how it looks: a `<div>` that only ever renders while
`open` is true has nothing to animate on the way out, so the panel now stays mounted
throughout, `aria-hidden` and `inert` both following `!open` in place of the panel's own
presence in the DOM. That is a different use of `inert` from the one Section 3 describes —
there, `inert` marks the calculator's own chrome while the panel sits over it; here, it marks
the panel itself while it sits behind nothing, closed and unreachable. A reader stopping at
Section 3 would not expect to find `inert` on the panel too.

A review after the branch looked finished found two more things worth a commit each: the
previous-calculation pill, `justify-end` and capped only by `max-w-full`, could grow left
into the clock's own corner once an operand was long enough — every result becomes the next
left operand, so this took no special effort to reach — closed by reserving the clock's
width on the pill's row so the two can never meet; and the clock's own tap target, 40×40
against the usual 44, widened to match now that growing it costs nothing a phone-sized
viewport hasn't already priced in.

## Verified

`make ci` green throughout every task, ending at **6 files, 54 tests** in the fast suite —
up from the 39 this branch was cut from: nine in `history.test.ts` (Task 1, one of them
added on review to pin the failure entry's discriminant), four across the panel (three for
its first render, one more for the focus-trap fix), and two for the keydown gate (Task 4).
`make frontend-integration` green at **9**, one more than before. Every `session.test.ts`
property — including the two `toEqual(initial)` proofs the whole design exists to protect —
passed untouched throughout; `session.ts` gained exactly the one line Task 1 needed, the
`export` on `Awaiting`, and nothing else.
