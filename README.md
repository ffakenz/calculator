# Calculator

A full-stack calculator: a React + TypeScript SPA over a Go backend that evaluates
one arithmetic operation per request. Every calculation is **exact** — operands and
results are rational numbers, not floats, so `0.1 + 0.2` is `3/10` and never
`0.30000000000000004`.

**Status:** both halves are built and tested. `make ci` is the gate for the pair.

## Setup

Requires **Go 1.25+** and **Node 22+**. Go also needs **`GOEXPERIMENT=jsonv2`**: the
`Makefile` exports it, so `make` targets just work, but a direct `go build` / `go test`
needs it set or the boundary's `encoding/json/v2` import will not compile
([why](backend/docs/overview.md)):

```bash
export GOEXPERIMENT=jsonv2     # only needed for direct go commands
```

The served binary is standard library only; the single third-party dependency is
test-only ([ADR 9](docs/adr/0009-schema-validation-in-the-contract-tests.md)) and is
what sets the Go floor. The frontend installs itself on first use — no separate step.

```bash
git clone <this repo> && cd calculator
make ci          # the commit gate, for both halves
```

`make ci` runs, in order: `go build`, `gofmt`, `go vet`, the backend's test-only
dependency check and its tests; then the generated client checked against the
contract, `tsc --noEmit`, the frontend's test-only dependency check, and its tests.
It needs no docker and takes seconds.

`make frontend-integration` is the other half of the gate: it brings the stack up,
runs the frontend's contract tests against the real service, and tears it down. It is
deliberately outside `make ci` so the commit gate stays fast; the workflow runs both.
Coverage for either half is `make backend-cover` / `make frontend-cover`.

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

## The whole thing, in containers

```bash
make up                  # builds both images and serves on :8080
PORT=9000 make up        # or pick a port
make down
```

One published port. The frontend image serves the built SPA through nginx and proxies
the contract's `/api` prefix to the service, which is **not published at all** — so the
browser talks to a single origin, no CORS is involved, and the `curl` examples below
work against `localhost:8080` exactly as they do against a directly-run backend.

That shape is not incidental. Vite inlines `import.meta.env` at **build time**, so
publishing the service separately would bake a hostname into the image and tie it to
one deployment. The bundle asks for the relative `/api/v1` instead, and nginx decides
where that goes — so the same image runs behind any host.

| Image | Base | Size | User |
| --- | --- | --- | --- |
| `calculator-backend` | `scratch` | ~9 MB | 65534 |
| `calculator-frontend` | `nginx-unprivileged:alpine` | ~82 MB | 101, listening on 8080 |

Neither container has a health check. The backend's `scratch` image has no shell for
one to run in, and it serves no endpoint that is not a calculation — a probe would have
to POST arithmetic, which is a strange thing to do once a second. `restart:
unless-stopped` covers the case a health check would.

## Running the frontend

```bash
make frontend-dev                # installs if needed, serves on :5173
```

Directly, from `frontend/`: `npm install && npm run dev`. Run the backend in another
shell — `ALLOWED_ORIGIN` already defaults to Vite's `http://localhost:5173`.

Two settings, both optional (`frontend/.env.example` has them):

| Variable | Default | What it does |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:8080/api/v1` | Where the calculation endpoint lives |
| `VITE_DISPLAY_DECIMALS` | `12` | How many decimal places a result is shown to ([ADR 6](docs/adr/0006-result-representation-and-display-precision.md)) |

The API client is generated from `docs/api-spec.yml` and never hand-written
([ADR 7](docs/adr/0007-openapi-as-the-contract-source.md)); `make frontend-client`
regenerates it and fails if what is checked in has drifted from the contract.

### What it does

It behaves like the calculator on a desk. Keys assemble `a op b`, and **each completed
operation is one call** — pressing a new operator confirms the pending one, so `=` is
never required, and the answer is carried into the next call
([ADR 11](docs/adr/0011-the-calculator-session-as-a-pure-key-fold.md)). Because a
result is a legal operand ([ADR 10](docs/adr/0010-every-result-is-a-valid-operand.md)),
the chain stays exact: `1 ÷ 3 × 3` is `1`, not `0.999999999999`.

The result is shown to `VITE_DISPLAY_DECIMALS` places, truncated rather than rounded,
with `…` when digits continue past the cut — every digit shown is an exact prefix.
Tapping the result shows the exact fraction instead.

A clock icon opens a panel over the keypad holding a tape of every calculation the
session has composed, oldest first, with a marked separator wherever AC or a delete
cleared something ([ADR 12](docs/adr/0012-session-history-beside-the-session.md)).

Below it, a lever selects the **mode**
([ADR 13](docs/adr/0013-calculator-modes-as-a-nested-alphabet.md)). *Basic* is the pad
above. *Extended* adds a column — `x²`, `x³`, `√`, `xʸ`, `1/x` — each one `power` call
against the service ([ADR 14](docs/adr/0014-exponentiation-in-the-rational-domain.md)),
so exactness survives: `√9` is `3`, and `√2` reports that no exact rational answers
rather than returning a rounded one. *Scientific* — parentheses and whole expressions —
is named on the lever and not yet selectable, the way ADR 2 named its variants before
shipping them. The alphabets nest, so widening never disturbs what is on screen;
narrowing asks first when the calculation showing needs a key the narrower pad has
dropped.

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

There are **three error codes**, and the set grows without churning. The code is the
contract; the message is for people.

| Code | Layer | Status |
| --- | --- | --- |
| `MALFORMED_INPUT` | boundary — the request never satisfied the contract | `400` |
| `DIVISION_BY_ZERO` | domain — a valid request whose result is a typed failure | `200` |
| `UNREPRESENTABLE_RESULT` | domain — an exact result with no rational form (`2^(1/2)`), or one too large to represent | `200` |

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
| [10 — Every result is a valid operand](docs/adr/0010-every-result-is-a-valid-operand.md) | A calculator chains, so the service must accept what it produces. Widening the operand grammar to exact rationals makes a chain of calls exact end to end. |
| [11 — The calculator session as a pure key-fold](docs/adr/0011-the-calculator-session-as-a-pure-key-fold.md) | The interesting part of the frontend is a state machine. Keeping it pure and describing effects rather than performing them makes the whole UX provable without a browser. |
| [12 — Session history beside the session](docs/adr/0012-session-history-beside-the-session.md) | A tape of what was calculated, folded beside the session rather than held inside it, so AC and delete keep exactly the proofs they had before it existed. |
| [13 — Calculator modes as a nested alphabet](docs/adr/0013-calculator-modes-as-a-nested-alphabet.md) | Basic, extended and scientific as one union whose key sets nest, so widening a mode can never invalidate what is on screen and only narrowing has to ask. |
| [14 — Exponentiation in the rational domain](docs/adr/0014-exponentiation-in-the-rational-domain.md) | `power` as a fifth binary operator rather than a new variant, exact or refused — which keeps ADR 3's line where it was drawn instead of crossing it for a square-root key. |

### Assumptions

- **v1 is one operation per request** — chaining is the client's business, and true
  operator precedence waits for the deferred `expression` variant.
- **The service is stateless.** No accumulator, and nothing server-side remembers a
  calculation once it has been answered; the repository port is reserved in ADR 8 and
  ships no code until something needs it. The frontend keeps its own history — a
  client-side, in-memory tape, per tab
  ([ADR 12](docs/adr/0012-session-history-beside-the-session.md)) — which is the
  SPA's memory, not the service's.
- **`POST` stands in for `QUERY`,** which is what a safe, idempotent calculation
  actually wants — browsers cannot carry it yet. The body is identical under both.
- **The composed stack is same-origin, so CORS is a development concern.**
  `ALLOWED_ORIGIN` exists because `npm run dev` puts the SPA on `:5173` and the service
  on `:8080`. Behind the compose file there is one origin and the grant goes unused —
  the path stays tested either way.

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
frontend/         React + TypeScript SPA
  src/domain        the calculator itself: pure, total, no React and no fetch
  src/api           generated client + the port that is the only thing on the wire
  src/ui            keypad and display — they render the fold, nothing more
  integration/      the real components against the running service, end to end
docs/             product spec, ADRs, architecture, api-spec.yml, prompt history
```

## Tests

Two kinds of test, because a test earns its place by proving something.

**Properties** (`backend/internal/domain`) state the pure core's laws over generated
values using `testing/quick`, Go's QuickCheck: commutativity, associativity,
identities, distributivity, `(a÷b)×b = a`, the operand grammar, canonical
lowest-terms rendering, the exponent laws in both directions, and that evaluation is
total and referentially transparent with the domain's two codes as its only failures.

**Contract tests** (`backend/internal/handling`) hold the boundary to
`docs/api-spec.yml`, loaded *at test runtime*. Every response is validated against
the whole schema with `kin-openapi` ([ADR 9](docs/adr/0009-schema-validation-in-the-contract-tests.md)),
so a constraint the document expresses is enforced whether or not a test names it.
Beside that sit the claims validation cannot express: that the boundary accepts
exactly the inputs the spec admits, that every error code is reachable, and the
documented examples replayed through the real handler. Editing the spec without
editing the code fails the build; that is the point.

Two fuzz targets cover totality: no input panics, and every fuzzed response conforms
to the schema.

```bash
make backend-test     # go test -count=1 ./...
make backend-cover    # coverage report
cd backend && go test ./internal/handling -run '^$' -fuzz FuzzHandler -fuzztime 30s
```

**97.0%** of the four layers, **83.1%** of the module. The difference is
`cmd/calculator` — the composition root, which reads two environment variables and
wires a server, and whose test would restate a config value rather than prove
anything. Within the layers only three statements are uncovered, all guards that
cannot be reached on purpose: the two parses the operand grammar has already
guaranteed, and the status for an error code this service does not define. Each is
commented where it sits.

`make ci` also runs `make backend-deps`, which fails the build if the served binary
links anything outside the standard library and this module. ADR 9 admits `kin-openapi`
on the condition that nothing shipped depends on it; this is that condition enforced
rather than asserted.

`-count=1` is load-bearing: the contract tests read a file outside the module, which
Go's test cache does not track, so a cached pass would hide spec drift.

### The frontend

The same two kinds, run in the cheapest place that can settle each.

**Properties** over `fast-check`
([ADR 11](docs/adr/0011-the-calculator-session-as-a-pure-key-fold.md)) sit beside the
pure core and need no backend, because `fast-check` generates the answers a service might
give — which reaches further than a stand-in calculator would: a result no arithmetic
over those keys could produce, or a failure arriving in the middle of a chain. `session`
states the fold's laws — any key sequence leaves a valid session and only ever sends a
calculation the contract admits; AC is absorbing; two operators in a row commit at most
one calculation; a percent asks for a hundredth of what is showing; an operator confirms
the pending operation with a computed operand rather than dropping it; delete unwinds all
the way to the beginning; a stale answer is ignored; and a chain of keys folds left to
right, that last one closed by a trivial integer `+ − ×` oracle, since the arithmetic
sits on both sides and cancels, leaving only the *carrying* under test. `entry` states
the typing buffer's laws; `rational` the operand grammar and exact-truncation rendering.
The line is that a claim stays here unless it needs a number the frontend cannot produce.

**The contract binding is the generated types and the backend**, not a frontend read of
the spec. Nothing on this side reads `docs/api-spec.yml`: the types are generated from it
and checked for drift ([ADR 7](docs/adr/0007-openapi-as-the-contract-source.md)), and the
contract itself is enforced by the backend's own tests. `parseRational`'s grammar is held
by its own properties and exercised by example against the service through the UI — no
longer *fuzzed* against the contract, the binding that retired with the text-scraping
oracle.

**Blackbox tests** drive the real components, split by what each can prove. The adapter's
totality against responses the contract forbids — non-JSON, a 500, a non-numeric
success — is a stubbed-`fetch` test of `calculatorAt`, which the real service cannot
produce. The `src/ui` tests are display scenarios — happy path, error paths, requests in
flight, the keyboard — fast against a fake at the port. The same components against the
stack `compose.yml` serves, through nginx on the path a browser takes, prove the pair
computes and renders end to end: `330 × 1.16 =` and `1 ÷ 3` then `× 3 =` coming back to
`1`. The keyboard is held to the keypad rather than to a table of aliases — the same
random key sequence run by clicking and by typing has to end in the same place. No
Playwright, and no second calculator.

```bash
make frontend-test         # vitest run, src only — no docker, seconds
make frontend-integration  # compose up → the integration suite → compose down
make frontend-cover        # coverage report
```

**98.1%** of statements and **100%** of functions outside the composition root; the
pure core is at 99.3%. What is uncovered is a handful of totality guards for states the
app cannot reach but the compiler cannot rule out — each commented where it sits — and
the two largest of the display's font-size buckets. The figure is the fast suite's alone;
the integration suite adds assurance the pair works, not lines. The report is browsable:
`make frontend-cover` writes `frontend/coverage/index.html`. `make frontend-deps` fails the build if
any production module reaches `fast-check`, `vitest` or Testing Library, directly or
through the integration suite: the same condition ADR 9 puts on the backend's test-only
dependency. It checks the imports rather than the built bundle, because minification
erases the names a bundle grep would look for.
