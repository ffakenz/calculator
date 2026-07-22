# 0009 — Auditing the Backend Against Its Own Documents

> i want you to act as expert auditor and QA engineer. the goal for this task is to
> audit/review the current backend against the docs and adrs. we want to address:
> gaps, issues, drifts, missing opportunities, contradictions. by the end also i want
> you to score your % of satisfaction and what do you recommend doing to achieve
> over 95%

The backend was built and `make ci` passed. The question this session asked was a
different one: not *does it work* but *does it hold the line the documents draw* —
the nine ADRs, `docs/api-spec.yml`, the two architecture narratives, the README, and
`CLAUDE.md`.

## 1. Verifying rather than reading

Claims were checked against the running code, not taken from the prose that made them.

| Claim | How it was checked | Result |
| --- | --- | --- |
| Nothing shipped leaves the standard library | `go list -deps ./cmd/calculator` | held |
| `big.Rat` stays inside the domain | `grep` outside tests | held |
| Dependencies point inward | per-package import graph | held |
| The spec is the source of truth | **15 mutations** of code and document | 15/15 failed the build |
| Coverage | `-coverpkg=./...` | 92.9% |
| The byte cap limits arithmetic cost | 30k-digit divide, timed | **4.6 ms — the claim was false** |

The mutation harness is what made the rest of the session possible. Renaming an error
code, remapping a status, adding a field to a response, flipping `ok`, dropping
`Allow`, relaxing the decoder, and four document-only edits all failed the build. That
is the property worth protecting, and every change below was re-checked against it.

## 2. What the audit found

Seventeen findings. The ones that mattered:

- **No CORS.** `OPTIONS` returned `405` and no response carried an `Access-Control-*`
  header. The React SPA this backend exists for could not call it from a browser at
  all. The README called this "an open decision", which is a fair description of a
  decision not taken and a poor description of a service that cannot serve its client.
- **Three off-contract responses.** An unknown path returned `text/plain`
  `"404 page not found"`, breaking ADR 5's fixed shape; a body over 64 KiB was refused
  with a message claiming it "is not a calculation", which it may well have been; and
  `Content-Type` was ignored entirely, so `text/plain` got a cheerful `200`.
- **A status map that was not exhaustive.** `if MALFORMED_INPUT { 400 } else { 200 }`.
  ADR 4 promises the code set grows; the next code would have inherited `200` silently.
- **ADR 9's invariant enforced by prose.** The documents named
  `go list -deps ./cmd/calculator` as *the check*. Nothing ran it.
- **Four documentation contradictions**, the sharpest being
  `backend/docs/architecture.md`'s "the only component that speaks HTTP" — false, since
  Mapping imports `net/http` and owns the status mapping, which is exactly what ADR 8
  assigns it. The responsibilities were right; the invariant sentence was not.

Scored **86%**: an excellent core, losing points at the boundary and in bookkeeping.

## 3. Two questions put back to the user

CORS wanted a decision, not an assumption. Asked whether to record it as an ADR:
**"implement now, no ADR"** — the same call ADR-less packaging got in
[0008](0008-the-backend-bottom-up.md) §17, and consistent with reserving ADRs for
architecture rather than tooling. It is nonetheless *in* `api-spec.yml`, because a
browser exercises it and ADR 7 makes that document what both sides obey.

On the off-contract responses: tighten the code, and widen the document too —
**"as long as the generated client does NOT inherit a non-JSON error path."** That
constraint decided the shape of the fix.

## 4. What changed, and two places the plan was wrong

The plan proposed documenting the `404` as an operation response and adding a
`maxLength` to `DecimalString`. Both were abandoned during implementation, for the
same reason: they would have written down something untrue.

- A `404` for an unknown path is not a response of `POST /calculations` — that path
  matches. Putting it there would describe a response that operation never gives. It is
  stated in `info.description` instead, where it is honest, and the code now answers
  `404` with **no body**, exactly as `405` does: no calculation was attempted, so there
  is no union to report, and the client is never handed prose to parse.
- `maxLength` on `DecimalString` would have asserted a per-operand bound the service
  does not enforce — inventing the very drift the audit exists to remove. The real
  bound is on the body, so the body is where it is documented.

The media type is now required, which broke three of the four README `curl` examples;
they omitted the header. Fixing them was part of the change, not a follow-up.

**The finding that reversed itself.** `ParseDecimal`'s unreachable `SetString` branch
was flagged as dead code. Measuring first: `big.Rat.SetString("1e1000000")` — nine
bytes — costs 16 ms and builds a million-digit numerator. The grammar gate is not only
a correctness check but a cost gate, and it must run first, which is *why* the branch
below it is unreachable. Removing it would mean dereferencing the nil a failure
returns. Kept, with the comment corrected to say what it is for. The audit's own
recommendation was wrong and the code was right.

**H3 proved rather than asserted.** A third error code was declared in the spec and
made reachable, with no status case. Under the old `if/else` it rode at `200` and
*passed schema validation* — silent drift. Under the exhaustive switch it returns
`500` and `TestEveryResponseConformsToTheSchema` catches it.

## 5. Tests the change earned

The inbound port of ADR 8 had never been substituted; the port's whole justification
was untested. It now is: a fixed calculator answering a failure the real evaluator
could not produce for `add`, proving Handling renders rather than computes, that a
refused request never reaches the core, and that what reaches the port is the
calculation the request described.

Request bodies are now validated against the document too, so `Calculation`, its
`oneOf` and its discriminator stopped being decoration: a property generates
perturbed bodies and checks that the boundary accepts exactly what the document
admits. Duplicate members — the other half of the key-order argument in the backend
overview — are tested rather than inherited from `json/v2`'s defaults.

The harness ends at **32 mutations, none escaping**, and the dependency gate fails the
build with exit 2 when a production file imports `kin-openapi`.

## 6. Committing

> changes accepted -> commit, you can sign if you want

Four commits, split by file boundary — which is as fine as the split goes without
hunk-level staging, since `handler.go` carries the cross-origin policy, the `404`, and
a comment correction at once. Signing failed: `commit.gpgsign` is set and pinentry
cannot prompt in an agent's shell. That was raised rather than worked around, because
bypassing a signing policy is not a call to make on someone's behalf; with the choice
returned, the commits landed unsigned.

Each commit was then checked out in a throwaway clone and run through `make ci`
independently. All four pass, so the history bisects rather than merely working at the
tip — the claim that the split was safe is measured, not assumed.

## 7. The harness stays out of the repository

> what does scratchpad/mutate.sh do?
>
> no we dont want to keep mutate.sh as part of project

It tested the tests. Coverage says a line ran; mutation testing says a line is
*checked*, and the two come apart exactly where a suite has assertions that do not
constrain anything. Each entry broke one thing on a scratch copy, ran the suite, and
required it to **fail**; a mutation that survived meant a hole. Half the entries broke
Go code, and the more interesting half edited `docs/api-spec.yml` and left the code
alone — which is what turns "OpenAPI is the source of truth" from a sentence into
something demonstrable.

It earned its keep twice: it proved a third error code used to ride at `200` *and pass
schema validation*, and it caught this session's own mistake, an assertion that
hardcoded `Vary: Origin` instead of reading it from the document, so deleting the
requirement from the spec changed nothing.

It is not kept. The mutation patterns are string-coupled to the source and rot the
moment a constant is renamed — which happened once mid-session and had to be caught by
treating a no-op pattern as a failure. It is a curated set aimed at this project's
stated invariants, not exhaustive generated mutation testing, and a run costs some
thirty full test cycles.

What that gives up is worth stating plainly: **the tests are unchanged, so the
properties the harness measured still hold** — the contract tests still fail on spec
drift, which is what it was measuring. What is gone is the periodic re-measurement,
the thing that would notice if a future refactor quietly loosened a binding. A suite
this dependent on being genuinely load-bearing is worth re-checking when it changes
shape, even if the instrument is rebuilt for the occasion rather than maintained.

## Outcome

Seventeen findings, all addressed. Cross-origin access implemented; three off-contract
responses closed; the status mapping made exhaustive; ADR 9's dependency rule enforced
by the build; four contradictions corrected; the inbound port exercised and requests
validated against the document. **97.9%** of the four layers covered, 83.3% of the
module — the difference being the composition root, whose test would restate a config
value. Both figures published rather than only the flattering one. Scored 86% at the
start of the session and 96% at the end, the remainder being the frontend's absence.
