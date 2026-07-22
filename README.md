# Calculator

A full-stack calculator: a React + TypeScript SPA over a Go backend that evaluates
one arithmetic operation per request. Every calculation is **exact** — operands and
results are rational numbers, not floats, so `0.1 + 0.2` is `3/10` and never
`0.30000000000000004`.

**Status:** the backend is built and tested. The frontend is not yet scaffolded.

## Setup

Requires **Go 1.25+** and **`GOEXPERIMENT=jsonv2`**. The `Makefile` exports the
flag, so `make` targets just work; a direct `go build` / `go test` needs it set, or
the boundary's `encoding/json/v2` import will not compile
([why](backend/docs/overview.md)):

```bash
export GOEXPERIMENT=jsonv2     # only needed for direct go commands
```

The served binary is standard library only; the single third-party dependency is
test-only ([ADR 9](docs/adr/0009-schema-validation-in-the-contract-tests.md)) and is
what sets the Go floor.

```bash
git clone <this repo> && cd calculator
make ci          # build, gofmt, go vet, tests — the commit gate
```

## Running the backend

```bash
make backend-run                 # serves on :8080
PORT=9000 make backend-run       # or pick a port
```

Directly, from `backend/`: `go run ./cmd/calculator`.

The browser blocks a cross-origin response unless the service grants the origin, so
the service grants one, read from `ALLOWED_ORIGIN` and defaulting to Vite's
`http://localhost:5173`. A deployment serving the SPA from elsewhere sets it:

```bash
ALLOWED_ORIGIN=https://calculator.example make backend-run
```

### In a container

```bash
make backend-image               # builds calculator-backend:latest
make backend-image-run           # builds and serves on :8080
PORT=9000 make backend-image-run # or pick a host port
```

A static binary on `scratch` — ~9 MB, no shell, no libc, running as uid 65534.
`GOEXPERIMENT=jsonv2` is set inside the build stage, so the image needs nothing
from your environment.

## Running the frontend

Not yet scaffolded. When it lands: `cd frontend && npm install && npm run dev`, with
the API client generated from `docs/api-spec.yml` — never hand-written
([ADR 7](docs/adr/0007-openapi-as-the-contract-source.md)).

## The API

One endpoint, `POST /api/v1/calculations`. The request is an operation union
discriminated by `kind`; the response is a result-or-error union whose shape is fixed
while its status turns on which layer failed. The contract is
[`docs/api-spec.yml`](docs/api-spec.yml) (OpenAPI 3.1) — the source of truth for both
sides.

Numbers cross as strings, never as JSON numbers: a JSON number is a float64 and would
lose exactness before the backend parsed it. Results are **exact rationals in lowest
terms**, and operands accept that same spelling alongside the decimal a person types
([ADR 10](docs/adr/0010-every-result-is-a-valid-operand.md)) — so a result can be sent
straight back as the next operand and a chain of calculations stays exact throughout.

### A calculation

```bash
curl -X POST localhost:8080/api/v1/calculations \
  -H 'Content-Type: application/json' \
  -d '{"kind":"binary","operator":"add","left":"0.1","right":"0.2"}'
```
```json
{ "ok": true, "result": "3/10" }
```

### A result with no finite decimal

```bash
curl -X POST localhost:8080/api/v1/calculations \
  -H 'Content-Type: application/json' \
  -d '{"kind":"binary","operator":"divide","left":"22","right":"7"}'
```
```json
{ "ok": true, "result": "22/7" }
```

`22/7` has no finite decimal form, so the wire carries the exact fraction and the
frontend decides how many digits to render
([ADR 6](docs/adr/0006-result-representation-and-display-precision.md)). The backend
never rounds.

### Chaining — the result becomes the next operand

```bash
curl -X POST localhost:8080/api/v1/calculations \
  -H 'Content-Type: application/json' \
  -d '{"kind":"binary","operator":"multiply","left":"22/7","right":"7"}'
```
```json
{ "ok": true, "result": "22" }
```

A calculator chains, and the frontend assembles a chain from single calls. Because the
operand grammar admits the exact rational the previous call answered with, `22 ÷ 7 × 7`
comes back as `22` rather than a rounded near-miss
([ADR 10](docs/adr/0010-every-result-is-a-valid-operand.md)). A zero denominator is
unspellable, so `1/0` is `MALFORMED_INPUT` rather than `DIVISION_BY_ZERO`.

### Division by zero — `200`, not `4xx`

```bash
curl -X POST localhost:8080/api/v1/calculations \
  -H 'Content-Type: application/json' \
  -d '{"kind":"binary","operator":"divide","left":"1","right":"0"}'
```
```json
{ "ok": false, "error": { "code": "DIVISION_BY_ZERO", "message": "division by zero" } }
```

The request was perfectly well-formed; only the arithmetic failed. Reporting that as
an HTTP error would pollute the one signal that should mean "a client sent something
we could not accept."

### Malformed input — `400`

```bash
curl -X POST localhost:8080/api/v1/calculations \
  -H 'Content-Type: application/json' \
  -d '{"kind":"binary","operator":"add","left":"x","right":"1"}'
```
```json
{ "ok": false, "error": { "code": "MALFORMED_INPUT", "message": "left is not a number" } }
```

Decoding is strict: a missing field, an unknown field, a duplicate field, trailing
content, an unknown `kind`, an unknown operator, or a non-numeric operand is rejected.
Field names are matched exactly — `LEFT` is not `left`. `Content-Type: application/json`
is required, not advisory, which is why every example above sends it; a body over 64 KiB
is refused unread, naming the limit.

There are exactly **two error codes**. The code is the contract; the message is for
people.

| Code | Layer | Status |
| --- | --- | --- |
| `MALFORMED_INPUT` | boundary — the request never satisfied the contract | `400` |
| `DIVISION_BY_ZERO` | domain — a valid request whose result is a typed failure | `200` |

Two statuses carry no body at all: `405` for a method the endpoint does not serve, and
`404` for any other path. Neither attempted a calculation, so neither has a union to
report — and so no response this service writes is a body the generated client cannot
read as the union.

## Design decisions

Every architecturally significant decision is an ADR in [`docs/adr/`](docs/adr/); the
design narrative is [`docs/architecture.md`](docs/architecture.md).

| Decision | Why it matters |
| --- | --- |
| [2 — Single operation as the calculation unit](docs/adr/0002-single-operation-as-the-calculation-unit.md) | A tagged union with one shipped variant. A third operand is *unrepresentable*, not runtime-rejected; `unary` and `expression` are named future variants. |
| [3 — Numbers as exact rationals](docs/adr/0003-numbers-as-exact-rationals.md) | Floats fail on the first example a user tries. Rationals are closed under `+ − × ÷`, and NaN, infinity and overflow stop being possible states. |
| [4 — Typed failures with stable error codes](docs/adr/0004-typed-failures-with-stable-error-codes.md) | Dividing by zero is domain behaviour, not an exception. Failures are values with documented codes. |
| [5 — Calculation over HTTP](docs/adr/0005-calculation-over-http.md) | One endpoint, a union in and a union out, with the status keyed to *which layer* failed rather than to severity. |
| [6 — Result representation and display precision](docs/adr/0006-result-representation-and-display-precision.md) | The wire stays lossless; rendering `1/3` to N places is the frontend's call. |
| [7 — OpenAPI as the contract source](docs/adr/0007-openapi-as-the-contract-source.md) | One machine-readable contract both sides obey; the TS client is generated from it. |
| [8 — Hexagonal backend](docs/adr/0008-hexagonal-architecture.md) | A pure core reached only through ports, dependencies pointing inward. |
| [9 — Schema validation in the contract tests](docs/adr/0009-schema-validation-in-the-contract-tests.md) | Responses are validated against the whole schema, so ADR 7's contract is enforced rather than asserted piecemeal. The one test-only dependency. |

### Assumptions

- **v1 is one operation per request** — chaining is the client's business, and true
  operator precedence waits for the deferred `expression` variant.
- **v1 is stateless.** No history, no accumulator; the repository port is reserved in
  ADR 8 and ships no code until something needs it.
- **`POST` stands in for `QUERY`,** which is what a safe, idempotent calculation
  actually wants — browsers cannot carry it yet. The body is identical under both.
- **The full-stack topology is still open.** The backend ships a container and grants
  one configured origin; a frontend image and a compose file wait for the frontend.

## Layout

```
backend/          Go service — hexagonal; what ships is standard library only
  Dockerfile        multi-stage build → static binary on scratch
  cmd/calculator    composition root
  internal/
    handling        net/http boundary: routing, status, response writing
    mapping         wire ↔ domain: strict decode, render, status
    service         application core behind an inbound port
    domain          pure kernel: Number, the operation union, the fold evaluator
frontend/         React + TypeScript SPA (not yet scaffolded)
docs/             product spec, ADRs, architecture, api-spec.yml, prompt history
```

## Tests

Two kinds of test, because a test earns its place by proving something.

**Properties** (`backend/internal/domain`) state the pure core's laws over generated
values using `testing/quick`, Go's QuickCheck: commutativity, associativity,
identities, distributivity, `(a÷b)×b = a`, the operand grammar, canonical
lowest-terms rendering, and that evaluation is total and referentially transparent
with `DIVISION_BY_ZERO` as its only failure.

**Contract tests** (`backend/internal/handling`) hold the boundary to
`docs/api-spec.yml`, loaded *at test runtime*. Every response is validated against
the whole schema with `kin-openapi` ([ADR 9](docs/adr/0009-schema-validation-in-the-contract-tests.md)),
so a constraint the document expresses is enforced whether or not a test names it.
Beside that sit the claims validation cannot express: that the boundary accepts
exactly the inputs the spec admits, that both error codes are reachable, and the
documented examples replayed through the real handler. Editing the spec without
editing the code fails the build; that is the point.

Two fuzz targets cover totality: no input panics, and every fuzzed response conforms
to the schema.

```bash
make backend-test     # go test -count=1 ./...
make backend-cover    # coverage report
cd backend && go test ./internal/handling -run '^$' -fuzz FuzzHandler -fuzztime 30s
```

**97.9%** of the four layers, **83.3%** of the module. The difference is
`cmd/calculator` — the composition root, which reads two environment variables and
wires a server, and whose test would restate a config value rather than prove
anything. Within the layers only two statements are uncovered, both guards that
cannot be reached on purpose: the parse that the operand grammar has already
guaranteed, and the status for an error code this service does not define. Each is
commented where it sits.

`make ci` also runs `make backend-deps`, which fails the build if the served binary
links anything outside the standard library and this module. ADR 9 admits `kin-openapi`
on the condition that nothing shipped depends on it; this is that condition enforced
rather than asserted.

`-count=1` is load-bearing: the contract tests read a file outside the module, which
Go's test cache does not track, so a cached pass would hide spec drift.
