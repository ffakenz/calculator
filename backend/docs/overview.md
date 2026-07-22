# Backend

A Go microservice exposing one REST endpoint, `POST /api/v1/calculations`, that
evaluates a single calculation over exact rational numbers and returns a
result-or-error union (ADR 5). The arithmetic is a pure core; HTTP is a thin edge.

## Stack at a glance

| Concern | Choice |
| --- | --- |
| Language | Go |
| HTTP | `net/http` (standard library) |
| Decode | `encoding/json` with `DisallowUnknownFields` — strict (ADR 5) |
| Numbers | `math/big` `big.Rat` behind a `Number` type (ADR 3) |
| Tests | `testing` + `testing/quick` (properties) + fuzzing; coverage via `make backend-cover`, with `go vet ./...` |
| Dependencies | standard library only |

**Standard-library-first.** No web framework, no router package, no third-party JSON
or assertion library: the standard library covers this service, and ADR 3's one
non-trivial need — arbitrary-precision rationals — is met by `math/big`, itself
standard library. `net/http` serves the single route, `encoding/json` with
`DisallowUnknownFields` gives the strict decode ADR 5 requires, and `big.Rat` sits
behind the `Number` type, referenced by nothing above the boundary. Fewer moving parts
mean fewer liabilities — the arithmetic is the only hard thing, and it is ours to
prove, not a framework's. A dependency beyond the standard library needs explicit
approval (per `CLAUDE.md`).

**Properties and goldens, also standard library.** `testing/quick` is Go's
QuickCheck: a property is stated once over generated values instead of a handful of
examples, which suits a domain whose correctness *is* a set of algebraic laws. Go's
native fuzzing covers totality — no input panics. And the contract tests read
`docs/api-spec.yml` at test runtime, taking its enums, patterns, required key sets
and documented examples as the oracle, so the spec and the Go types cannot drift
apart in silence. No assertion library, no property framework, no YAML dependency.

See [architecture.md](architecture.md) for the hexagonal layers (ADR 8) and their
invariants.
