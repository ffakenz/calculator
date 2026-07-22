# Backend

A Go microservice exposing one REST endpoint, `POST /api/v1/calculations`, that
evaluates a single calculation over exact rational numbers and returns a
result-or-error union (ADR 5). The arithmetic is a pure core; HTTP is a thin edge.

## Stack at a glance

| Concern | Choice |
| --- | --- |
| Language | Go |
| HTTP | `net/http` (standard library) |
| Decode | `encoding/json/v2` — case-sensitive, strict (ADR 5) |
| Numbers | `math/big` `big.Rat` behind a `Number` type (ADR 3) |
| Tests | `testing` + `testing/quick` (properties) + fuzzing; coverage via `make backend-cover`, with `go vet ./...` |
| Contract tests | `kin-openapi` — schema validation, test-only (ADR 9) |
| Dependencies | standard library only in everything that ships |
| Packaging | multi-stage `Dockerfile` → static binary on `scratch` |
| Cross-origin | one configured origin, `ALLOWED_ORIGIN` (default `http://localhost:5173`) |

**Standard-library-first.** No web framework, no router package, no third-party JSON
or assertion library: the standard library covers this service, and ADR 3's one
non-trivial need — arbitrary-precision rationals — is met by `math/big`, itself
standard library. `net/http` serves the single route, `encoding/json/v2` gives the
strict decode ADR 5 requires, and `big.Rat` sits behind the `Number` type,
referenced by nothing above the boundary. Fewer moving parts mean fewer
liabilities — the arithmetic is the only hard thing, and it is ours to prove, not a
framework's. A dependency beyond the standard library needs explicit approval (per
`CLAUDE.md`).

**Why v2 for decoding.** `encoding/json` matches object members to struct fields
*case-insensitively*, and `DisallowUnknownFields` only fires when no case-folded
match exists. So `LEFT` is accepted as `left` and fills it: the request names a
field the contract does not define, the service answers with an operand the request
never supplied, and — because the last match wins — the result depends on JSON key
order, which RFC 8259 gives no meaning. Two semantically identical documents would
compute differently, both reporting success. v1 offers no option to tighten this;
v2 matches case-sensitively by default, rejects unknown members on request, and its
`UnmarshalRead` consumes a single value to EOF, so trailing content is rejected too.

The cost: v2 is standard library but **experimental**, so the build needs
`GOEXPERIMENT=jsonv2` and the API carries no compatibility promise. The `Makefile`
exports the flag; a direct `go` command needs it set or the module will not compile.
Decoder errors are also coarser than hand-written checks — a missing member, an
unknown member and trailing content arrive as one error, so their messages collapse
while the `code` stays exact (ADR 4). Note that `encoding/json` keeps its loose
matching for backward compatibility even once v2 is the default implementation, so
this is a deliberate import choice, not something a Go upgrade delivers.

**Cross-origin access.** The SPA runs on a different origin in development — Vite on
`:5173`, the service on `:8080` — so the browser preflights every call and blocks the
response unless the service grants the origin. The service grants **one** origin, read
from `ALLOWED_ORIGIN` and defaulting to Vite's, the same shape `PORT` already uses. A
wildcard would work and is not used: it lets any page on the internet read the
response, and a deployment has exactly one frontend to name. An origin that is not the
configured one gets the identical response *without* the grant, so the refusal is the
browser's, not a status code the contract has to carry.

The policy is a `net/http` handler wrapping the mux — `Vary: Origin` on every
response, the grant when it is owed — and the preflight is a method the endpoint
serves, so it sits with the other methods rather than in the wrapper. No ADR: like
packaging, this moves no layer, contract shape, or invariant. It is nonetheless *in*
`docs/api-spec.yml`, because a browser exercises it and ADR 7 makes that document the
contract both sides obey.

**Properties from the standard library.** `testing/quick` is Go's QuickCheck: a
property is stated once over generated values instead of a handful of examples,
which suits a domain whose correctness *is* a set of algebraic laws. Go's native
fuzzing covers totality — no input panics. No assertion library, no property
framework.

**One test-only exception.** The contract tests validate real requests and
responses against `docs/api-spec.yml` with `kin-openapi` (ADR 9), so every
constraint the document expresses is enforced rather than the subset a test names.
It is reachable only from `_test.go` files; `go list -deps ./cmd/calculator`
resolves to the standard library and this module alone — run by `make backend-deps`
inside `make ci`, so the condition fails the build rather than resting on review. It
does set the module's Go floor at 1.25.

See [architecture.md](architecture.md) for the hexagonal layers (ADR 8) and their
invariants.
