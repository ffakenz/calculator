# CLAUDE.md

Conventions for the full-stack calculator application. This file is the single
source of truth for how we work; the architecture itself lives in the ADRs — read
`docs/adr/` before changing it. Keep this file current.

## Project

A full-stack calculator: a React + TypeScript SPA that calls a Go backend to
evaluate one arithmetic operation per request. The backend keeps a pure,
exact-rational domain core behind a hexagonal boundary; the API contract is
OpenAPI-first and the frontend's client is generated from it. Priorities, in
order: **correctness, clarity, and maintainability — over extra features.**

## Status

**Both halves are built.** `backend/` is a Go module serving
`POST /api/v1/calculations` through the four hexagonal layers, packaged by
`backend/Dockerfile`. `frontend/` is a Vite + React + TypeScript SPA: a pure key-fold
domain, the generated client behind a port, and a keypad that renders the fold
(ADR 11). A root `Makefile` (`make ci`) gates the pair. The architecture is recorded in
11 ADRs (`docs/adr/`), `docs/architecture.md`, the contract `docs/api-spec.yml`
(OpenAPI 3.1), and the prompt history (`docs/prompts/`). Both halves are containerized
and `compose.yml` serves the pair behind one port (`make up`).

## Architecture decisions

Every architecturally significant decision is a numbered ADR under `docs/adr/`
(`NNNN-kebab-title.md`; body **Status · Motivation · Decision · Consequences**;
indexed in `docs/adr/README.md`). Numbers are sequential and never reused; a
reversed decision is **superseded, never edited** (mark `Superseded by ADR M`).
Read the relevant ADRs before making architectural changes; record new decisions
as new ADRs. `docs/architecture.md` holds the design narrative; `docs/api-spec.yml`
is the contract.

## Repository layout

- `frontend/` — React + TypeScript SPA, dependencies pointing inward like the
  backend's. `src/domain` is the calculator itself — pure, total, importing neither
  React nor `fetch`: `key` (the keypad alphabet), `entry` (the literal being typed),
  `rational` (parse the operand grammar, render decimals), `session`
  (`reduce(session, key) → { session, command }` plus `applyOutcome`), `history`
  (the tape beside the session — what was composed, and where it was cleared),
  `mode` (which keys a mode offers and whether a session survives a switch),
  `outcome`. `src/api` holds the generated `schema.d.ts` and the port that is the only
  thing on the wire. `src/ui` renders the fold and dispatches keys; `App`/`main`
  compose. Local UI state only — no shared store in v1 (ADR 11); the session history
  is a second pure fold beside the session rather than a store (ADR 12), and the mode is
  a lens over the alphabet held beside both rather than inside `Session` (ADR 13).
  `integration/`
  drives the real components against the running service, proving the pair computes
  and renders end to
  end; it is the only test code outside `src`, and there are no shared test doubles.
- `backend/` — Go microservice, **hexagonal**, dependencies pointing inward
  (ADR 0008), one package per layer under `internal/`: **Handling**
  (`internal/handling` — the `net/http` boundary: routing and status, no domain
  logic) → **Mapping** (`internal/mapping` — wire↔domain: strict decode, parse
  strings → `Number`, encode result-or-error → status) → **Service**
  (`internal/service` — application core behind an inbound port) → **Domain**
  (`internal/domain` — pure kernel: operation union, `Number`, fold evaluator,
  typed errors). `cmd/calculator` is the composition root. **Repository** is a
  reserved outbound port and ships **no code** — v1 is stateless, nothing would
  reference it, and ADR 0008 is its record until something does.
- `docs/` — `product-spec.md`, `adr/`, `architecture.md`, `api-spec.yml`, `prompts/`.
- Root — `README.md`, `Makefile` (`ci` gate, backend targets),
  `.github/workflows/ci.yml`, `compose.yml`. Both halves are containerized
  (`backend/Dockerfile` → static binary on `scratch`; `frontend/Dockerfile` +
  `frontend/nginx.conf` → the built SPA on unprivileged nginx, proxying `/api` to the
  service). Containers and compose are tooling, recorded in the overviews and the
  README rather than an ADR.

## Scope

v1 ships exactly one shape of calculation; the rest is **structurally deferred**,
not merely "optional" (ADR 0002, 0003).

### Operations
- **Shipped:** `add`, `subtract`, `multiply`, `divide`, `power` — a single `binary`
  operation, a tagged union discriminated by `kind`. A third operand or nesting is
  *unrepresentable*, not runtime-rejected. `power` is binary because `x²`, `√x` and
  `1/x` are `x^2`, `x^(1/2)` and `x^-1` (ADR 0014); it is **exact or refused**, so
  `9^(1/2)` is `3` and `2^(1/2)` is `UNREPRESENTABLE_RESULT`, never an approximation.
  Which of these a keypad offers is the **mode's** business (ADR 0013), never the fold's.
- **Deferred by design:** negate and percentage as first-class operations (a future
  `unary` variant — note ADR 0010 deliberately made them chained binary calls instead,
  so promoting them is a supersede, not an extension); parentheses and whole expressions
  over a tokenizer, parser and AST (a future `expression` variant, and the `scientific`
  mode the lever already names); a **scientific number type** for values with no exact
  rational form, which is what would make `√2` answer rather than fail. `ʸ√x` is
  deferred with them: it needs `power(x, 1/y)`, and spelling `1/y` is either arithmetic
  in the frontend or a second operator. Do not add these without an ADR.

### Frontend (React + TypeScript)
- A physical calculator's keypad, responsive with basic mobile support. Keys fold
  into a session (ADR 0011); an operator **confirms and continues**, so `=` is never
  required, and each completed operation is one call whose answer is carried into the
  next (ADR 0010).
  The main display holds the expression as it is built — the committed operand, its
  operator, and the operand under them once there is one — and the result once one is
  submitted; a pill above it holds the last calculation the user composed. The display
  renders no `=`. A clock button opens a panel over the keypad holding a tape of every
  calculation the session has composed, oldest first, marked wherever AC or a delete
  cleared something (ADR 0012).
  Illegal input is unrepresentable rather than validated: the literal
  being typed takes one decimal point, is never empty, and deletes back to `0`;
  deleting past that unwinds the operator and then the operand under it. The first
  operator takes whatever is showing as its left operand, so a leading minus makes a
  number negative by the ordinary meaning of `0 − n`. The keyboard is a second keypad:
  digits, `+ - * /`, `=`/Enter, `c`/Escape for AC, Backspace, `%`, `n`, and in extended
  mode `^` and `r` — Escape instead closes whichever panel is open, and while one is, no
  key reaches the calculator underneath. The mode gates the keyboard exactly as it gates
  the pad: a keystroke the mode draws no button for is left to the browser.
- A lever below the clock selects the mode (ADR 0013): **basic**, **extended** (one more
  column — `x²`, `x³`, `√`, `xʸ`, `1/x`), and **scientific**, which is named and not yet
  selectable. The alphabets nest, so widening always keeps the session; narrowing keeps
  it only when every operator the session could still act on survives, and otherwise the
  lever asks — cancel, or clear and switch. Confirming dispatches the ordinary `clear`
  key, so the tape marks it exactly as AC would. Mode lives outside `Session`; `reduce`
  never sees one.
- Renders the exact result to at most `VITE_DISPLAY_DECIMALS` places (default 12),
  truncated toward zero rather than rounded, trailing zeros trimmed, appending `…`
  when nonzero digits continue; the exact fraction is one tap away — live once a
  result is showing, inert while the display holds an expression. Long division via
  native `BigInt` — no dependency (ADR 0006).
- `%` divides what is showing by a hundred and `±` on an answered value subtracts it
  from zero — both ordinary chained calls. While a literal is being typed, `±` edits
  its sign instead, or the digits after it could not be typed.

## Domain & contract invariants

Load-bearing; hold these everywhere (ADR 0003–0008).

- **Numbers are exact rationals.** Domain `Number` is smart-constructed over
  `math/big.Rat`; **nothing above the boundary references `big.Rat`** — existence
  proves validity. The domain is closed under `+ − × ÷` (guard ÷0) and under `power`
  wherever the answer is rational; where it is not, the answer is a typed failure rather
  than an approximation, so the closure is never quietly broken (ADR 0014).
- **Strings on the wire, never JSON numbers** (a JSON number is float64 and loses
  exactness). Results are **exact rationals in lowest terms** (`^-?\d+(/[1-9]\d*)?$` —
  e.g. `"1/3"`, `"5"`, `"-7/2"`); operands accept that spelling *and* the decimal a
  person types (`^-?\d+(\.\d+|/[1-9]\d*)?$`), so **every result is a valid operand**
  and a chain of calculations stays exact (ADR 10). A zero denominator is unspellable,
  making `1/0` `MALFORMED_INPUT` rather than `DIVISION_BY_ZERO`. Inside a fraction
  `big.Rat.SetString` honours base prefixes and reads `"010/2"` as `4`, so the fraction
  form is built from two base-10 `big.Int`s instead. The backend **never rounds**;
  display precision is the frontend's.
- **One endpoint:** `POST /api/v1/calculations` (POST stands in for `QUERY`).
  **Strict decode**: unknown `kind`/`operator`, missing field, extra field, duplicate
  member, trailing content, or a body not declared `application/json` → rejected at the
  boundary. A method the endpoint does not serve is `405`, any other path is `404`, and
  both carry **no body**: no calculation was attempted, so no response this service
  writes is one the generated client cannot read as the union. Decoding uses
  **`encoding/json/v2`**: it matches field names case-sensitively and rejects duplicate
  members, where `encoding/json` would accept `LEFT` as `left` and make the answer
  depend on JSON key order. Needs `GOEXPERIMENT=jsonv2` — the `Makefile` exports it;
  direct `go` commands need it.
- **Result-or-error union, fixed shape, variable status:** `{ ok: true, result }`
  | `{ ok: false, error: { code, message } }`.
- **Three error codes** (ADR 0004, 0014), string-only, the set grows but never
  churns: `MALFORMED_INPUT` (boundary — bad number or unknown operator) → **400**;
  `DIVISION_BY_ZERO` and `UNREPRESENTABLE_RESULT` (domain) → **200**, carried inside
  the union. `UNREPRESENTABLE_RESULT` covers both an exact result with no rational form
  and one too large to represent — no caller can act differently on them, so they share
  a code and part on the message. The **code is the contract**, the message is for
  humans. Domain failures must not inflate the 4xx rate — they are a metric keyed by
  code. A code with no case in `mapping/render.go` falls through to **500** on purpose:
  an unreported code is this service's fault, not the caller's.
- **OpenAPI is the source of truth** (ADR 0007). `docs/api-spec.yml` (3.1) defines
  the contract; the TS client is **generated** (`openapi-typescript` +
  `openapi-fetch`), a build artifact — reviewed, regenerated, **never hand-edited**.
  The backend enforces the same contract and is the authority: never trust a
  client-constructed value.

## Engineering principles

Write both layers with a functional discipline — think in Haskell, even in
TypeScript and Go. Correctness comes first, then clarity, then maintainability;
skip features that trade against those. Where this discipline meets Go's grain
(which embraces `nil` and zero values), keep the spirit and apply it to our own
domain and APIs rather than contorting the language. The points below are
non-negotiable; hold them everywhere.

- **Composition over inheritance.** Compose small functions and values into
  behaviour. Prefer higher-order functions and type composition — unions,
  records, small interfaces — over class hierarchies. No class `extends` in
  TypeScript; in Go, favour small interfaces and function values.
- **Immutability and referential transparency.** Same input, same output, no
  observable side effects, so a call can be replaced by its result. TypeScript:
  `const`/`readonly`, never mutate inputs or shared state. Go: never mutate
  arguments; return new values. The arithmetic core is pure; side effects (HTTP,
  I/O) live only at the edges.
- **Curry-Howard everywhere.** Types are propositions, programs are proofs. Make
  illegal states unrepresentable and let the compiler discharge the proof:
  precise types, discriminated unions, and smart constructors that validate at
  the boundary so a value's existence proves its validity — parse, don't
  validate. The next three principles are facets of this one.
- **Total functions only.** Every function is defined for every value of its
  input type — no partial functions. No unchecked indexing, `head`/`get`, or
  non-null assertion (`!`); use an exhaustive `switch` with a `never` default in
  TypeScript. Inputs outside the valid domain — division by zero (a typed domain
  failure) or malformed/non-numeric input (a typed boundary failure) — are
  returned as typed errors, never thrown.
- **Errors as types, not exceptions.** Model failure in the type system and
  return it. TypeScript: a `Result<T, E>` / discriminated union (`{ ok: true;
  value } | { ok: false; error }`); no `throw` for expected failures. Go: return
  the concrete failure type beside a comma-ok discriminant
  (`(Number, Failure, bool)`) rather than the `error` interface — `error` admits
  any implementation, so a handler must re-classify what it receives and can only
  guess when the match fails. Reserve `panic` for the truly unrecoverable.
- **Never null as a value.** Model absence explicitly; never use `null` or
  `undefined` (TypeScript, under `strictNullChecks`) or a nil pointer (Go) as a
  stand-in for "no value" — use an `Option`-style union or the comma-ok idiom, and
  never return `(nil, nil)`. (Go's `error` slot being nil on success is the "no
  error" proof, and is fine.)
- **TDD.** Red-green-refactor: write the failing test first, then the code to pass
  it, then refactor — outside-in from the API (backend) and UI behaviour
  (frontend), plus unit tests for the pure core (see Testing).
- **Self-documenting code.** Names and types carry the meaning; no comments unless
  genuinely unavoidable, such as pinning a non-obvious external constraint. If a
  piece needs a comment to be understood, simplify it instead.
- **No dead code** — every line in production is reachable and used.
- **No test-only code in production.** Production (`main`) code exists only to
  solve the problem. Never add anything to it purely to serve tests — no
  test-only flag, branch, backdoor, hook, or internal exported just so a test can
  reach it. Tests drive the real API and ports; the seam is the boundary, not a
  hole cut for the test. (Test files and test-only build files are not production
  code — this is about what ships.)

## Dependencies

Keep the footprint minimal: prefer the standard library and a small, well-
understood toolset — fewer dependencies, fewer liabilities, less to prove correct.
The approved set is fixed by decision record:

- **Backend — Go standard library only in everything that ships:** `net/http`,
  `encoding/json`, `math/big`, `testing` (with `testing/quick` for properties and
  `go test -fuzz`), `go vet`. One **test-only** exception, `kin-openapi` for
  contract schema validation (ADR 0009) — it must stay unreachable from any
  non-test file; `go list -deps ./cmd/calculator` is the check, run by
  `make backend-deps` inside `make ci` so it fails the build rather than review.
- **Frontend:** Vite, Vitest, React Testing Library, Tailwind CSS,
  `openapi-typescript`, `openapi-fetch`, and one **test-only** exception,
  `fast-check` for the properties (ADR 11) — it must stay out of what ships, which
  `make frontend-deps` checks by grepping `src` for imports of a test-only package or of
  the integration suite. The built bundle would not do: minification erases the names it
  would look for. `js-yaml` is pinned by an
  `overrides` entry to a patched release, because `openapi-typescript` still resolves
  a vulnerable one transitively.

**Never add a dependency beyond these without explicit user approval — a human in
the loop.** No `npm install <pkg>` / `package.json` addition and no `go get` /
`go.mod` require on your own initiative. When one seems warranted, propose it with
the rationale and alternatives considered, then wait for sign-off — and record it,
since the approved set is an ADR-level decision.

## Testing

- **A test earns its place by proving something.** Two kinds qualify: algebraic
  **properties** of the pure core, and **contract tests binding `docs/api-spec.yml`
  to the code**. A test that restates a struct, a config value, or a field tag does
  not — it duplicates the code instead of constraining it.
- **Properties** use the standard library's `testing/quick` (Go's QuickCheck) with
  hand-written generators, plus fuzz targets for totality. They live beside the
  pure core in `backend/internal/domain`: the field laws (commutativity,
  associativity, identities, distributivity, `(a÷b)×b = a`), the exponent laws
  (`x^0 = 1`, `x^1 = x`, `x^(a+b) = x^a · x^b`, and in both directions that an exact root
  raised back reproduces its input while a perfect power is always recognised as one —
  the second is what a root that floored by a single unit would break), the operand
  grammar, *every result is a valid operand* (ADR 0010), canonical lowest-terms
  rendering, and *evaluation is total and referentially transparent, and its only
  failures are the domain's two codes*.
- **Frontend properties** use **`fast-check`** (ADR 0011) beside `src/domain`, and need no
  backend — the fold is pure, so `fast-check` generates the outcomes a service might give,
  which reaches further than a stand-in calculator would (a result no arithmetic over the
  keys could produce, a failure mid-chain). `session` states the fold's laws: any key
  sequence leaves a valid session and only sends calculations the contract admits, AC is
  absorbing, two operators in a row commit at most one calculation, a percent asks for a
  hundredth of what is showing, an operator confirms the pending operation with a computed
  operand rather than dropping it, delete unwinds to the beginning, a stale answer is
  ignored, and a chain of keys folds left to right — the last driven by a trivial integer
  `+ − ×` oracle, since the same arithmetic sits on both sides and cancels, leaving the
  *carrying* under test. `history` states the tape's laws: it only ever grows and never
  rewrites what is on it, a mark never leads the tape, consecutive marks collapse, and
  every calculation the user composed is recorded exactly once while the `%` and `±` calls
  the calculator issues on their behalf are not — a one-key power is the user's, so it is
  taped. `mode` states the alphabets' nesting (ADR 13): no mode takes a key away from a
  narrower one, widening never has to clear, `initial` is expressible everywhere so
  clearing always makes a switch legal, and — the claim the lever rests on — a mode can
  only ever put operators it admits on the wire.
  `entry` states the typing buffer's laws; `rational` the operand
  grammar and exact-truncation rendering (ADR 6). **A claim belongs in `src/domain` unless
  it needs a number the frontend cannot produce.**
- **The contract binding is the generated types and the backend, not a frontend runtime
  read.** Nothing on this side reads `docs/api-spec.yml`: the client types are generated
  from it and checked for drift (ADR 7, `make frontend-client`), and the contract itself
  is enforced by the backend's own tests (ADR 9). `parseRational`'s operand grammar is
  held by its own properties in `rational.test.ts` and exercised by example against the
  running service through the UI — it is no longer *fuzzed* against the contract, the one
  binding retired when the text-scraping oracle went.
- **The port adapter and the running service each carry the tests only they can.**
  `calculatorAt` is proven total against responses the contract *forbids* — non-JSON, a
  500, a non-numeric success — with a stubbed `fetch` in `src/api/calculator.test.ts`,
  which the real service cannot produce. The `src/ui` blackbox tests are **display
  scenarios** — the happy path, the error paths, requests in flight, the keyboard —
  through the real components against a fake at the port, never Playwright and never a hook
  cut into a component. `frontend/integration` drives those same components against the
  stack `compose.yml` serves, proving the real pair computes and renders end to end
  (`make frontend-integration`, outside `make ci` so the commit gate needs no docker).
  **No second calculator**: nothing reimplements the domain's rational arithmetic to serve
  a test.
- **Contract tests** live in `backend/internal/handling` and hold the boundary to
  `docs/api-spec.yml`, loaded at test runtime. Every response — including every
  fuzz iteration — is **validated against the whole schema** with `kin-openapi`
  (ADR 0009), so a constraint the document expresses is enforced whether or not a
  test names it. Alongside it sit the claims validation cannot express: that the
  boundary accepts *exactly* the inputs the spec admits, that both error codes are
  reachable, and the documented examples replayed through the real handler. Editing
  the spec without editing the code fails the build; that is the point.
- Run backend tests with **`-count=1`** (what `make backend-test` does): the
  goldens read a file outside the module, which Go's test cache does not track, so
  a cached pass would hide spec drift.
- Coverage is a spec deliverable: `make backend-cover`, `make frontend-cover`.
- Test-first is the **TDD** principle made concrete: outside-in from the API
  boundary (backend) and UI behaviour (frontend), plus properties for the pure
  core. The domain evaluator and the `Number` smart constructor are the
  highest-value units.
- The gate before a commit is `make ci` — for the backend: build, `gofmt`, `go vet`,
  the test-only dependency check, tests; for the frontend: the generated client
  checked against the contract, `tsc --noEmit`, the test-only dependency check, tests.
  It needs no docker and takes seconds. `.github/workflows/ci.yml` runs the same gate on
  push, and `make frontend-integration` after it — so the claims that need the stack up
  are proven on every push even though they are not in the local gate.

## Commits

- Conventional Commits: `type(scope): summary` — types: `feat`, `fix`, `docs`,
  `test`, `refactor`, `chore`, `build`, `ci`. Scope is usually `frontend` or
  `backend`; ADRs land as `docs:`, one file per commit.
- One logical change per commit; imperative, concise messages.
- Keep the prompt-history backlog (spec instruction) under
  `docs/prompts/NNNN-title.md` so the build history stays reproducible.

## Documentation & deliverables

- **ADR-first:** architectural decisions live in `docs/adr/` (the primary home),
  the design narrative in `docs/architecture.md`, and the API contract in
  `docs/api-spec.yml`.
- `README.md` must cover: setup, how to run the frontend and the backend, example
  API calls (request/response), and design rationale (pointing to the ADRs).
- Deliverables: this repo with frontend + backend code, the README above, unit
  tests with a coverage report, and optionally a Docker setup.

## Build, test, run

- From the root: `make ci` (the commit gate, both halves), `make frontend-integration`
  (the frontend against the running stack — brings `compose.yml` up, waits, runs the
  suite, tears it down), `make backend-cover` / `make frontend-cover` (coverage reports),
  `make backend-run` (serves on `PORT`, default 8080), `make frontend-dev` (serves on
  5173, installing first if needed).
- Backend, directly (from `backend/`): `go build ./...`, `go vet ./...`,
  `go test -count=1 ./...`, `go run ./cmd/calculator`. Fuzz a target with
  `go test ./internal/domain -run '^$' -fuzz FuzzParseOperand -fuzztime 30s`
  (same shape for `FuzzHandler` under `./internal/handling`). **Every direct `go`
  command needs `GOEXPERIMENT=jsonv2`** — the `Makefile` exports it, a bare shell
  does not, and without it the module will not compile.
- Frontend, directly (from `frontend/`): `npm install`, `npm run dev`,
  `npm run build`, `npm test` (Vitest, `src` only), `npm run test:integration` (needs the
  stack up, and `CALCULATOR_BASE_URL` if it is not on 8080), `npm run lint`
  (`tsc --noEmit` — there is no
  ESLint), `npm run generate:api`. The generated client is an artifact: regenerate it
  from `docs/api-spec.yml`, never hand-edit it, and `make frontend-client` fails the
  build when what is checked in has drifted.
- `VITE_API_BASE_URL` (default `http://localhost:8080/api/v1`) and
  `VITE_DISPLAY_DECIMALS` (default 12) configure the frontend; `frontend/.env.example`
  documents both.
- Container: `make backend-image` builds `calculator-backend:latest`;
  `make backend-image-run` builds and serves it (`PORT=9000 make backend-image-run`
  to remap). The image is a static binary on `scratch`, running as uid 65534.
- `ALLOWED_ORIGIN` (default `http://localhost:5173`) is the one origin the service
  grants; a browser on any other is refused by its own CORS check. It matters in
  development, where Vite and the service are separate origins; behind `compose.yml`
  there is one origin and the grant goes unused.
- Full stack: `make up` builds both images and serves on `PORT` (default 8080),
  `make down` stops them, `make logs` follows. One published port — nginx serves the
  SPA and proxies `/api` to the service, which is not published. `VITE_API_BASE_URL`
  is baked at **build** time, so the image asks for a relative `/api/v1` and works
  behind any host without a rebuild.

## Tooling

- `.claude/skills/new-adr/` — scaffold the next ADR (next number, template body,
  `README.md` index entry). Use when recording a decision.
- `.claude/agents/code-reviewer.md` — focused review against these conventions
  (hexagonal, exact-rational domain, the contract, functional discipline); run
  after a change, before committing.

## Working style

- Incremental and small: focused changes, clarity over cleverness.
- Decide → record the ADR → implement; read the relevant ADRs before touching the
  architecture, and keep this file, the ADRs, and the README in sync.
