# 6. Backend Technology Stack

## Status

Accepted

## Motivation

The backend hosts the arithmetic core (ADRs 2–4) and the HTTP boundary (ADR 5).
The spec fixes the language — Go; what is left is how much to build on top of it.
Correctness, clarity, and maintainability, plus the minimal-dependency principle,
point the same way: the standard library covers this service, and ADR 3 already
names the one non-trivial capability it needs — arbitrary-precision rationals —
which the standard library also provides.

## Decision

- Go, **standard-library-first**: no web framework, no router package, no
  third-party JSON or assertion library. A dependency beyond the standard library
  needs explicit approval (per `CLAUDE.md`).
- `net/http` serves the single route of ADR 5. `encoding/json` decodes it, with
  `Decoder.DisallowUnknownFields()` supplying the strict decode ADR 5 requires.
- `math/big` (`big.Rat`) is the `Number` implementation of ADR 3 — the one
  capability the domain leans on, and it is standard library. Nothing above the
  boundary references `big.Rat` directly.
- Tests use the `testing` package; the coverage report (a spec deliverable) is
  `go test ./... -cover`, and `go vet ./...` is part of the gate.

## Consequences

- Fewer moving parts, fewer liabilities: the arithmetic is the only hard thing, and
  it is ours to prove, not a framework's.
- `net/http`'s routing is enough for one endpoint. If the surface grows past what it
  handles cleanly, revisit then — not now.
- No framework upgrade treadmill; the team owns the whole stack.
- Idiomatic Go stays within reach of the functional discipline (`CLAUDE.md`) — small
  interfaces and function values — without contorting the language.
