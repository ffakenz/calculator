# Prompt History 008 — The Backend, Bottom-Up

Date: 2026-07-21 – 22

Eight ADRs, a design narrative and an OpenAPI contract described a Go service that
nobody had written. This session wrote it — `backend/` from empty module to a
running `POST /api/v1/calculations` — bottom-up under TDD, with a testing rule that
shaped the code as much as the ADRs did: **a test earns its place by proving
something**, so only algebraic properties and spec-derived goldens survive.

**Outcome:** a Go module across the four hexagonal layers of
[ADR 8](../adr/0008-hexagonal-architecture.md) — `internal/domain` (exact-rational
`Number`, sealed operator and calculation unions, the fold evaluator, typed
failures), `internal/service` (inbound port), `internal/mapping` (strict decode,
result-or-error rendering with the status keyed to the layer that failed),
`internal/handling` (the `net/http` boundary), and `cmd/calculator`. What ships
imports only the standard library; the one third-party dependency is test-only
([ADR 9](../adr/0009-schema-validation-in-the-contract-tests.md)). Tests are
properties over `testing/quick`, two fuzz targets, and contract tests that validate
every response against [`api-spec.yml`](../api-spec.yml) *at test runtime*. 98.7%
statement coverage over `internal/`; `make ci` is the gate; `backend/Dockerfile`
packages it as an 8.8 MB static binary on `scratch`.

Four spec-drift experiments confirmed the contract tests are live — changing an enum,
a pattern, a documented example, or the error-code set each broke the build. Two
review rounds and the user's own questions caught what the properties had not: a
case-insensitive JSON match that answered `6 + 3 = 1002`, a fallback that would have
reported server defects as client errors, and an unbounded request body. Two rules
emerged and were applied repository-wide: **ADRs and comments state present reality**,
while decisions and their history live in commits.

---

### 1. Build the backend, bottom-up, and keep only tests that prove things
> your goal in this session is to scaffold + implement backend (bottom-up) inside
> backend/ folder. use tdd to develop but once you get to a green commit, follow-up
> with a refactor if needed, or to prune tests so to only keep those that are define
> as proofs or properties.
> for that would be great to use a testing library such as quickcheck for haskell to
> write down properties as we go
> so for instance, we need properties about core pure functionality, such as valid
> expersions and fold evaluator. do not keep those test that proof data structure,
> configs, uses json cursors, etc. all we care is about having golden tests btw our
> api-spec and existing types

Planned the work as five phases, each red → green → commit → refactor/prune, and
settled the three questions below before writing a line.

### 2. Three decisions before the first line
> [plan-mode answers] stdlib: testing/quick + fuzz · structural + executable
> examples · omit the repository port; the ADR is the record

**Property library:** `testing/quick` is the standard library's QuickCheck, so the
"Go standard library only" decision in the [backend overview](../../backend/docs/overview.md)
stood unamended and no ADR was needed. It has no shrinking, so the generators produce
small-magnitude values to keep counterexamples readable; native fuzzing covers
totality. **Golden depth:** the tests read the spec at runtime — enums, patterns,
required key sets, declared methods, and every documented example replayed through
the real handler — rather than hand-copying fixtures. **Repository port:** ADR 8
reserves it, but v1 is stateless and nothing would reference an interface, so it
ships no code and the ADR stays its record; `backend/docs/architecture.md` now says
so explicitly.

### 3. What the discipline changed in the code

Writing properties first pushed decisions the code would not otherwise have made.
`Number` wraps `big.Rat` **by value**, so its zero value is a valid zero and nothing
is nilable. `Operator` and `Calculation` are **sealed interfaces** — unexported
methods, constructor-only access — so the fold dispatches exhaustively with no
`default` branch and no `panic`. A missing request field needed no pointer: it decoded
to `""`, which no smart constructor accepts, so absent and malformed operands left by
the same door — elegant, and *wrong for a reason that took a review to see* (§4). And
after the first green, the response union's marker method was
replaced by `status()`, which deleted a free function and turned two inert methods
into the thing that carries [ADR 5](../adr/0005-calculation-over-http.md)'s
layer-keyed status.

Two mutation checks were run to prove the tests bite rather than decorate: removing
the operand grammar gate was caught by a property (`big.Rat` had quietly accepted
`6897e5`), and three separate edits to `api-spec.yml` each failed the goldens. One
gap the coverage report exposed — strict decoding rejected trailing content but
nothing tested it — became its own assertion.

### 4. The review round

The [`code-reviewer`](../../.claude/agents/code-reviewer.md) agent found a **blocker
the whole property suite had missed**: `encoding/json` matches object keys to struct
fields *case-insensitively*, and `DisallowUnknownFields` only fires when no
case-folded match exists. So `{"left":"6","right":"3","LEFT":"999"}` answered
`{"ok":true,"result":"1002"}` — an extra field accepted where the contract says
`additionalProperties: false`, and an operand overwritten by a name the request never
legitimately used. The random `unknownName` generator had roughly a one-in-ten-million
chance of ever drawing `LEFT`; the fix is a deterministic case-variant table driven by
the spec's own `required` list, and `Decode` now reads the body as an exact set of
named strings instead of into a struct. Reverting to the struct decoder now fails that
test on all four fields, both as a rename and as a shadow.

The review also drove three changes worth naming. **Failures stopped being Go
`error`s**: the `error` interface admits any implementation, so the render layer had
an `asFailure` fallback that guessed `MALFORMED_INPUT` for anything unrecognised —
a server-side defect would have been reported as a client error, inflating the very
signal [ADR 5](../adr/0005-calculation-over-http.md) protects. Returning
`(Number, Failure, bool)` through the port made the guess unrepresentable and deleted
the fallback. **The request body is now bounded** (64 KiB) with read and write
timeouts: two 2M-digit operands had cost about seven seconds of CPU and a 6 MB
response from one request. And **405 joined the spec** — the handler had always
returned it, but an undocumented status is drift under
[ADR 7](../adr/0007-openapi-as-the-contract-source.md), so the contract now declares
it and the test derives both the status and the `Allow` header from there.

Three smaller notes were accepted as recorded rather than fixed: `Number`'s
by-value `big.Rat` shares backing arrays on copy, so the unenforced invariant is that
no method may use an operand as an arithmetic destination; the nil-interface hazard on
the sealed unions is unavoidable in Go and held off by constructor-only access; and
`ParseDecimal`'s `SetString` check is unreachable but kept, since ignoring the flag
would risk a nil dereference.

### 5. The README, and a mechanism the docs still named

The review's last finding was an absence: `CLAUDE.md` had been edited to claim
`Root — README.md, Makefile`, but no README existed. The first source and a `make ci`
gate had landed with nothing telling a human how to run them. Wrote it — setup, both
layers' run commands, the four API examples with their exact responses, the two-code
error table, and a design-rationale table pointing at each ADR — then verified every
example against a running server before committing, since a README that lies is worse
than none.

Fixing the blocker also falsified three documents. `CLAUDE.md`, the
[backend overview](../../backend/docs/overview.md) and the
[backend architecture](../../backend/docs/architecture.md) all named
`DisallowUnknownFields` as *the* strict-decode mechanism — the one the review had just
proved insufficient. They now describe the exact-key-set decode and say why the
obvious approach fails, so the next person does not reintroduce it. `CLAUDE.md`'s
"errors as types" principle changed too: it had prescribed Go's `error` interface,
which is what allowed the guessing fallback, and now prescribes the concrete failure
type beside a comma-ok discriminant.

### 6. What `make backend-run` does
> what does: make backend-run?

`cd backend && go run ./cmd/calculator` — foreground, compiled fresh each time, no
artifact left behind. It serves on `$PORT` (default 8080), and because it does not
depend on `backend-build`, it skips the gate; `make ci && make backend-run` is the
combination worth knowing.

### 7. Save the session
> ok save the session in docs/prompts/

Recorded the session as this entry, `0008`, following
[007](0007-aligning-claude-md-to-the-calculator.md)'s skeleton. Correcting §3 in the
process: it had described the pointer-free missing-field trick as a standing design
choice, which the review had since overturned — the record now marks it as superseded
rather than leaving a falsehood in the history.

### 8. Is there a library for this?
> what is backend/internal/handling/spec_test.go suppose to do? [...] isn't there a
> library to parse openapi.yml? [...] which ones are the industry standard. also note
> i would like to add swagger to backend http server

Three questions, and the third turned out to conflict with an ADR. **swaggo/swag is
code-first** — annotations in Go comments *generate* the spec — which is the exact
inverse of [ADR 7](../adr/0007-openapi-as-the-contract-source.md), and it emits
Swagger 2.0 besides. **go-swagger** is OpenAPI 2.0 only and will not support v3;
our contract is 3.1, so it was disqualified before the direction question arose.
Only **kin-openapi** parses 3.1 and consumes rather than generates.

Swagger UI was dropped at the user's call. Investigating it did surface a
constraint worth keeping: `go:embed` cannot use `..`, verified by compiling
`//go:embed ../../../docs/api-spec.yml` and getting *"invalid pattern syntax"* — so
the module cannot embed the contract where it lives.

### 9. Schema validation instead of enumeration
> [decision] adopt kin-openapi (test-only)

Spiked before committing, which paid off twice. **v0.128.0 cannot parse this
document** — it rejects OpenAPI 3.1's schema-level `examples` as *"extra sibling
fields"* — so the version that works forces the module's Go floor from 1.21 to 1.25,
a cost recorded in [ADR 9](../adr/0009-schema-validation-in-the-contract-tests.md)
rather than discovered later. And driving `openapi3filter` through
`routers/gorillamux` would have pulled a router into a service that deliberately has
none; building the `routers.Route` directly from the parsed document avoids it.

The suite lost 152 lines and gained reach: every response, including every fuzz
iteration, is now checked against the whole schema instead of the constraints a test
happened to name. Three mutations confirmed it bites — a decimal result, an extra
response key, and a renamed operator each failed, the last because `doc.Validate`
caught the document contradicting its own example before any handler ran.

### 10. ADRs record reality, not archaeology
> why do u mention first impl in adr 9? we should define adrs to reflect reality not
> past decisions made unless past decisions affected are formers adrs superseeded by
> this one
> can we make sure this is no present in any former adr / doc

ADR 9's motivation had narrated the hand-written spec reader it replaced — code that
was never an ADR, so nothing was being superseded and the history did not belong in
the record. Rewrote it around the standing forces instead: enforcing ADR 7 means
either enumerating the schema's constraints or validating against them, and
validation cannot be built from the standard library.

Audited every ADR and doc for the same pattern. ADRs 1–8 were clean — their
backward references are all ADR-to-ADR, which is the permitted kind. Three docs were
not: `backend/docs/architecture.md` and `CLAUDE.md` both framed the test suite as
what *survives*, implying a pruning that a reader has no way to see, and the same
passages still described enumeration after the code had moved to validation.

### 11. Index the new record
> i think we missing to mention adr 9 in root README

It was in the README's prose twice but absent from its **Design decisions** table,
and the same gap existed in `docs/architecture.md`'s key-decisions table. Both fixed,
then all nine checked across the three indexes: 2–9 appear in each, and 1 stays only
in the ADR index, being the meta-record rather than a design decision.

### 12. Where test files live, and one file per concept
> can't we have all _test files inside a test folder [...] or is this the go standard?
> yes split operation.go into operator.go and calculation.go
> but question, wouldn't calculation live into evaluate.go?

Test files beside their package is a **toolchain rule**, not a convention: Go
associates tests with a package by directory, and the standard library interleaves
`builder.go` with `builder_test.go` throughout. The separation this project wants
comes from the package clause instead — every test file here is `package X_test`, so
it can reach only the exported API and no `export_test.go` backdoor exists.

Splitting by *kind* (types here, functions there) is a Go anti-pattern; splitting by
*concept* is the norm. `operation.go` held two of ADR 2's concepts, so it became
`operator.go` (which arithmetic) and `calculation.go` (the operation union). The
follow-up question improved the result: `Evaluate` exists only to expose the
unexported `evaluate()`, so it belongs with the union — which meant `evaluate.go`
disappeared rather than surviving as a three-line file, and `evaluate_test.go` was
renamed to pair with `calculation.go`. The domain is now four files, one concept each.

### 13. What the delegation to `Number` buys
> we have added operations to number and also declared operators [...] why not doing
> the whole operations as part of the operator logic?

Two measurements answered it. `big.Rat` and the `Number.r` field appear in exactly
**one file** — moving arithmetic into the operators would spread the representation
across two and end ADR 3's promise that the type can be swapped without touching the
domain. And the sets differ: ADR 3 declares the domain closed under **seven**
operations (including negate, percentage, integer powers), while ADR 2 ships **four**
operators. The four-to-four correspondence is a coincidence of v1 that ends when
`unary` lands. Kept, with the encapsulation caveat recorded: it is convention, not
compiler-enforced, since everything sits in one package.

### 14. Why the boundary cannot just use a struct
> i dont understand the problemn in LEFT filling left [...] if encoding/json/v2 or
> another std library can help here we should make use of it

The decisive evidence was ordering. With a struct decoder, `{"left":"6",…,"LEFT":"999"}`
answers **1002** and `{"LEFT":"999","left":"6",…}` answers **9** — same members,
different order, different arithmetic, `ok: true` both times. JSON objects are
unordered by RFC 8259, so the service was computing from something that carries no
meaning. Any casing wins the slot, `lEfT` included.

A related idea — putting `UnmarshalJSON` on `Number` and `Operator` to fold the
parsers into the codec — was tested and rejected on evidence: custom unmarshalers run
*after* field-name matching, so they do not touch the bug at all; `encoding/json`
cannot unmarshal into a sealed interface, which would cost `Operator` its exhaustive
dispatch; and the domain would end up implementing a wire interface, against ADR 8.

### 15. The json/v2 migration, evaluated before committing
> i want to see encoding/json/v2 migration live and eval its trade off
> do it but not commit yet, leave everything local for analysis

Built it locally first. `encoding/json/v2` matches case-sensitively, rejects unknown
members, and its `UnmarshalRead` consumes one value to EOF — so the key-set check and
the trailing-content check both dissolve into the decoder. Measured: `decode.go` 45 →
38 logic lines, and boundary fuzz throughput roughly **six times higher** (318k execs
in 26s → 1.19M in 30s) with the per-request map allocation gone.

The costs, also measured: the module needs `GOEXPERIMENT=jsonv2` or it will not
compile — `go build`, `go test`, `go vet` and the editor language server all fail
without it — and three distinct diagnostics collapse into one decoder error, so
"right is missing" becomes "right is not a decimal number". The `code` is unchanged,
so ADR 4's contract holds while its human half loses precision.

### 16. Where this decision belongs, and what comments are for
> why are u adding ADR 10? i dont think this is an architecture shift isn't it?
> note that comments must reflect reality not decisions made.
> we keep decisions made in commits

Both corrections landed on the same principle. **ADR 10 was withdrawn**: ADR 5 had
already decided strict decoding, and json/v2 is only which standard-library package
honours it — no layer, contract or invariant moved. The contrast with ADR 9 makes the
line clear: kin-openapi amended a stated policy, json/v2 *is* standard library and
amends nothing. The rationale went to `backend/docs/overview.md`, where tech-stack
choices live.

The comment rule then found a comment that was **factually wrong**: a contract test
still described `encoding/json`'s case-insensitive matching, which the code no longer
uses. Six others argued for choices rather than describing code — two citing ADRs, one
describing `unary` and `expression` as variants that do not exist. All rewritten to
state what is there. Comments pinning genuine external constraints were kept: `big.Rat`
accepting more than the contract, `-count=1` versus the test cache, the experiment flag.

### 17. Packaging
> lets create a std dockerfile for backend

A multi-stage build — `golang:1.25` compiling a static `CGO_ENABLED=0` binary into
`scratch`. **8.82 MB**, no shell, no libc, running as uid 65534 (numeric, because
`scratch` has no `/etc/passwd`). `GOEXPERIMENT=jsonv2` is set inside the build stage,
so the image needs nothing from the host. Verified by running it: all four documented
examples correct, the case-variant still rejected, `PORT` override working. No ADR —
packaging is tooling, so it is recorded in the overview and the README.

### 18. One endpoint, or one per operation
> as per requirements [...] "Expose endpoints for calculator operations" and here we
> are exposing only one [...] wdyt?

Assessed, not changed. A URL cannot carry ADR 2's discriminant: `unary` would fit
`/negate`, but an `expression` is a tree with no single operator, so the path space
stops being uniform exactly when the domain grows. `POST /calculations` also names a
resource where `POST /add` names a verb — the single endpoint is the more RESTful
reading. And under ADR 7 one endpoint plus a discriminated union gives the generated
client an exhaustively-checkable operator, which four functions would not. The
requirement reads as "expose an API for the operations", and all four are enumerated
in the spec's `Operator` enum.

### 19. Save the session
> save the session into docs/prompts following convention

Extended this record with §12–§18 and refreshed the outcome summary. Sections after
§7 sit beyond the original save-the-session turn because the session continued past
it; the record stays chronological rather than being reordered to hide that.
