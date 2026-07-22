# Prompt History 008 — The Backend, Bottom-Up

Date: 2026-07-21

Eight ADRs, a design narrative and an OpenAPI contract described a Go service that
nobody had written. This session wrote it — `backend/` from empty module to a
running `POST /api/v1/calculations` — bottom-up under TDD, with a testing rule that
shaped the code as much as the ADRs did: **a test earns its place by proving
something**, so only algebraic properties and spec-derived goldens survive.

**Outcome:** a standard-library-only Go module across the four hexagonal layers of
[ADR 8](../adr/0008-hexagonal-architecture.md) —
`internal/domain` (exact-rational `Number`, sealed operator and calculation unions,
the fold evaluator, typed failures), `internal/service` (inbound port),
`internal/mapping` (strict decode, result-or-error rendering with the status keyed to
the layer that failed), `internal/handling` (the `net/http` boundary), and
`cmd/calculator`. Tests are properties over `testing/quick` plus two fuzz targets,
and goldens that read [`api-spec.yml`](../api-spec.yml) *at test runtime* as their
oracle. 97.7% statement coverage; `make ci` is the gate. Three drift experiments
confirmed the goldens are live: changing an enum, a pattern, or a documented example
in the spec each broke the build.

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
`default` branch and no `panic`. A missing request field needs no pointer: it decodes
to `""`, which no smart constructor accepts, so absent and malformed operands leave by
the same door. And after the first green, the response union's marker method was
replaced by `status()`, which deleted a free function and turned two inert methods
into the thing that carries [ADR 5](../adr/0005-calculation-over-http.md)'s
layer-keyed status.

Two mutation checks were run to prove the tests bite rather than decorate: removing
the operand grammar gate was caught by a property (`big.Rat` had quietly accepted
`6897e5`), and three separate edits to `api-spec.yml` each failed the goldens. One
gap the coverage report exposed — strict decoding rejected trailing content but
nothing tested it — became its own assertion.
