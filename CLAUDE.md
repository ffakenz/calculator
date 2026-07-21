# CLAUDE.md

Conventions for the full-stack calculator application. This file is the single
source of truth for how we work in this repository; keep it current.

## Project

A full-stack calculator: a React (TypeScript) frontend that consumes a Go
backend REST microservice to perform arithmetic. The frontend handles input,
validation, and result display; the backend exposes JSON endpoints for the
operations, validating inputs and handling edge cases. Priorities, in order:
**correctness, clarity, and maintainability — over extra features.**

## Status

Greenfield. Only `docs/product-spec.md` and this file exist so far; the frontend
and backend are yet to be scaffolded. The sections below describe the intended
structure and toolchain — treat the commands as the target interface until the
code lands, then keep this file in sync with what actually exists.

## Repository layout

- `frontend/` — React + TypeScript single-page app; calls the backend API.
- `backend/` — Go microservice exposing the REST calculator API (JSON).
- Repo root holds the `README.md`, and optionally a `Dockerfile` /
  `docker-compose.yml` to run both together.
- `docs/` — `product-spec.md` and any design notes.

## Scope

### Operations
- Required: addition, subtraction, multiplication, division.
- Optional: exponentiation, square root, percentage.

### Frontend (React + TypeScript)
- Intuitive UI for entering operands/operations and displaying results.
- Client-side input validation and error handling.
- Responsive design, with basic mobile support.

### Backend (Go REST API)
- REST endpoints for the operations, returning JSON.
- Validate inputs and handle edge cases explicitly — division by zero,
  non-numeric or missing data — with meaningful error responses, never panics.

## Technology

- Frontend: React with TypeScript (strict).
- Backend: Go — idiomatic REST service; JSON request/response.
- Tests: unit tests for both layers, with a coverage report.
- Optional: a Dockerfile / compose setup to run frontend + backend together.
- Library and framework versions live in the build manifests, not here.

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
  TypeScript. Inputs outside the valid domain — division by zero, √ of a
  negative, non-numeric input — are returned as typed errors, never thrown.
- **Errors as types, not exceptions.** Model failure in the type system and
  return it. TypeScript: a `Result<T, E>` / discriminated union (`{ ok: true;
  value } | { ok: false; error }`); no `throw` for expected failures. Go: return
  and handle `error` with typed or sentinel values; reserve `panic` for the truly
  unrecoverable.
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
- **No dead code**, and no test-only hooks in production paths — the API boundary
  is the seam for tests.

## Dependencies

Keep the footprint minimal: prefer the standard library and a small, well-
understood toolset — fewer dependencies, fewer liabilities, less to prove correct.
**Never add a dependency without explicit user approval — a human in the loop.**
That means no `npm install <pkg>` / `package.json` addition and no `go get` /
`go.mod` require on your own initiative. When one seems warranted, propose it with
the rationale and the alternatives considered, then wait for sign-off.

## Testing

- Unit tests cover the arithmetic and validation logic on both layers; produce a
  coverage report (a spec deliverable).
- Test-first is the **TDD** principle made concrete: outside-in from the API
  boundary on the backend and from UI behaviour on the frontend, plus unit tests
  for the pure core.
- The validation gate before a commit is build + lint + tests for whichever
  layer(s) changed.

## Commits

- Conventional Commits: `type(scope): summary` — types: `feat`, `fix`, `docs`,
  `test`, `refactor`, `chore`, `build`, `ci`. Scope is usually `frontend` or
  `backend`.
- One logical change per commit; imperative, concise messages.
- Keep a prompt-history backlog (spec instruction): record the prompts that drove
  the work under `docs/` so the build history stays reproducible.

## Documentation & deliverables

- `README.md` must cover: setup instructions, how to run the frontend and the
  backend, example API calls (request/response), and design decisions or
  assumptions.
- Record design decisions and assumptions as you make them; the README is their
  home (optionally a short ADR under `docs/adr/` for a substantial one).
- Deliverables: this repo with frontend + backend code, the README above, unit
  tests with a coverage report, and optionally the Docker setup.

## Build, test, run (intended)

Scaffolding is pending; these are the target commands per toolchain.

- Frontend (from `frontend/`): `npm install`, `npm run dev`, `npm run build`,
  `npm test`, `npm run lint`.
- Backend (from `backend/`): `go mod download`, `go run .`, `go build ./...`,
  `go test ./... -cover`, `go vet ./...`.
- Full stack (optional): `docker compose up` from the repo root.

Once the toolchain exists, consider a root `Makefile` wrapping the common
frontend + backend targets, and update this section to match.

## Working style

- Incremental and small: focused changes, clarity over cleverness.
- Decide, note the decision, then implement; keep this file and the README
  current as the project takes shape.
