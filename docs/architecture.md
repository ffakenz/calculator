# Architecture

A React single-page app ([frontend](../frontend/docs/overview.md)) talks to a Go
microservice ([backend](../backend/docs/overview.md)) over one endpoint,
`POST /api/v1/calculations` (ADR 5). The request is the operation union of ADR 2; the
response is a result-or-error union whose shape is fixed while its HTTP status turns on
which layer failed. The client is generated from the OpenAPI contract, not hand-written
(ADR 7), so both sides obey one description. The backend is **hexagonal** — a pure core
wrapped by adapters that reach it only through ports (ADR 8).

```mermaid
flowchart TB
  subgraph FE["Frontend — React + TypeScript"]
    direction TB
    UI["Input and advisory validation"]
    FClient["Generated API client (ADR 7)"]
    FDisp["Result display — exact rational → N decimals + …"]
    UI --> FClient --> FDisp
  end

  subgraph BE["Backend — Go, hexagonal (ADR 8)"]
    direction TB
    Handling["Handling — driving adapter<br/>net/http: routing, request/response, status"]
    Mapping["Mapping — wire DTO ↔ domain<br/>strict decode, encode, status map (ADRs 3–6)"]
    Service["Service — inbound port<br/>evaluate a calculation; pure orchestration (ADR 2)"]
    Domain["Domain core<br/>operation union · Number (big.Rat) · fold evaluator (ADRs 2–4)"]
    Repo["Repository — outbound port (reserved)<br/>stateless in v1; future history/accumulator (ADRs 2, 8)"]
    Handling --> Mapping --> Service --> Domain
    Service -.-> Repo
  end

  FClient ==>|"POST /api/v1/calculations · operands as decimal or exact-rational strings"| Handling
  Handling ==>|"200 result or DIVISION_BY_ZERO · 400 MALFORMED_INPUT · result: exact rational"| FClient
  FClient --> FDisp
```

## The backend in layers

Outside-in; a request descends and the result-or-error ascends back. Each layer is
composable and independently testable (ADR 8); the detail and invariants live in
[backend/docs/architecture.md](../backend/docs/architecture.md).

| Layer | Role | Holds |
| --- | --- | --- |
| **Handling** | Driving adapter — the `net/http` boundary | Routing, request/response, status write (ADR 5) |
| **Mapping** | Wire ↔ domain translation | Strict decode into `Number`, encode of the union, status mapping — parse, don't validate (ADRs 3–6) |
| **Service** | Application core, inbound port | The use case "evaluate a calculation"; pure orchestration (ADR 2) |
| **Domain** | Pure kernel | Operation union, `Number`, the fold (default) evaluator, typed errors (ADRs 2–4) |
| **Repository** | Outbound port, **reserved** | No adapter in v1 (stateless); the seam for a future accumulator/history shell (ADRs 2, 8) |

## The frontend in brief

An input/editor, advisory validation that mirrors the contract, the generated API
client, and the result display that owns display precision — detail in
[frontend/docs/architecture.md](../frontend/docs/architecture.md).

## Key decisions

| Decision | ADR | Detailed in |
| --- | --- | --- |
| Single operation union, folded | [2](adr/0002-single-operation-as-the-calculation-unit.md) | backend architecture |
| Exact-rational `Number` | [3](adr/0003-numbers-as-exact-rationals.md) | backend architecture |
| Typed failures, two codes | [4](adr/0004-typed-failures-with-stable-error-codes.md) | backend architecture |
| Strict boundary, layer-keyed status | [5](adr/0005-calculation-over-http.md) | api-spec.yml, backend architecture |
| Exact result on the wire; display precision | [6](adr/0006-result-representation-and-display-precision.md) | frontend architecture |
| OpenAPI is the contract source | [7](adr/0007-openapi-as-the-contract-source.md) | api-spec.yml |
| Hexagonal layering | [8](adr/0008-hexagonal-architecture.md) | backend architecture |
| Contract enforced by schema validation | [9](adr/0009-schema-validation-in-the-contract-tests.md) | backend architecture, overview |
| Every result is a valid operand | [10](adr/0010-every-result-is-a-valid-operand.md) | api-spec.yml, backend architecture |

The result crosses as an exact rational (ADR 6); how many decimals to render is the
frontend's decision, and the endpoint never rounds. Operands admit that same spelling,
so the frontend can send a result straight back and a chain stays exact (ADR 10). The response union is
transport-agnostic — the same value a later WebSocket or `QUERY` mode would carry
(ADR 5) — so the status is HTTP's, the union is the contract's.
