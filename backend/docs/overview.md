# Backend

A Go microservice exposing one REST endpoint, `POST /api/v1/calculations`, that
evaluates a single calculation over exact rational numbers and returns a
result-or-error union (ADR 5). The arithmetic is a pure core; HTTP is a thin edge.

## Stack at a glance

| Concern | Choice |
| --- | --- |
| Language | Go |
| HTTP | `net/http` (standard library) |
| Decode | `encoding/json` into an exact key set — strict (ADR 5) |
| Numbers | `math/big` `big.Rat` behind a `Number` type (ADR 3) |
| Tests | `testing` + `testing/quick` (properties) + fuzzing; coverage via `make backend-cover`, with `go vet ./...` |
| Contract tests | `kin-openapi` — schema validation, test-only (ADR 9) |
| Dependencies | standard library only in everything that ships |

**Standard-library-first.** No web framework, no router package, no third-party JSON
or assertion library: the standard library covers this service, and ADR 3's one
non-trivial need — arbitrary-precision rationals — is met by `math/big`, itself
standard library. `net/http` serves the single route, `encoding/json` reads the body
into an exact key set for the strict decode ADR 5 requires, and `big.Rat` sits
behind the `Number` type, referenced by nothing above the boundary. Fewer moving parts
mean fewer liabilities — the arithmetic is the only hard thing, and it is ours to
prove, not a framework's. A dependency beyond the standard library needs explicit
approval (per `CLAUDE.md`).

**Properties from the standard library.** `testing/quick` is Go's QuickCheck: a
property is stated once over generated values instead of a handful of examples,
which suits a domain whose correctness *is* a set of algebraic laws. Go's native
fuzzing covers totality — no input panics. No assertion library, no property
framework.

**One test-only exception.** The contract tests validate real requests and
responses against `docs/api-spec.yml` with `kin-openapi` (ADR 9), so every
constraint the document expresses is enforced rather than the subset a test names.
It is reachable only from `_test.go` files; `go list -deps ./cmd/calculator`
resolves to the standard library and this module alone. It does set the module's Go
floor at 1.25.

See [architecture.md](architecture.md) for the hexagonal layers (ADR 8) and their
invariants.
