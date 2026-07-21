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
| Tests | `testing`; coverage via `go test ./... -cover` |
| Dependencies | standard library only |

Standard-library-first, no framework — the rationale and the full stack decision are
in [ADR 6](../../docs/adr/0006-backend-technology-stack.md). See
[architecture.md](architecture.md) for the layers and components.
