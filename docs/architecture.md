# Architecture

A React single-page app (ADR 7) talks to a Go microservice (ADR 6) over one
endpoint, `POST /api/v1/calculations` (ADR 5). The request is the operation union of
ADR 2; the response is a result-or-error union whose shape is fixed while its HTTP
status turns on which layer failed. The client is generated from the OpenAPI
contract, not hand-written (ADR 8), so both sides obey one description.

```mermaid
flowchart TB
  subgraph FE["Frontend — React + TypeScript"]
    direction TB
    Input["Input and advisory validation<br/>mirrors the contract"]
    ClientTS["Generated API client<br/>openapi-typescript + openapi-fetch"]
    Display["Result display<br/>exact rational → N decimals + …"]
    Input --> ClientTS
    ClientTS --> Display
  end

  subgraph BE["Backend — Go, net/http"]
    direction TB
    Decode["Strict decode<br/>DisallowUnknownFields"]
    Op["Operation union<br/>kind: binary, operator, left, right"]
    Eval["Fold evaluator<br/>over Number (big.Rat)"]
    Outcome["Typed result-or-error"]
    Decode -->|"unknown field, operator, or non-numeric operand"| Malformed["MALFORMED_INPUT → 400"]
    Decode --> Op --> Eval --> Outcome
    Malformed --> Outcome
  end

  ClientTS ==>|"POST /api/v1/calculations<br/>operands as decimal strings"| Decode
  Outcome ==>|"200 result or DIVISION_BY_ZERO<br/>400 MALFORMED_INPUT<br/>result: exact rational string"| Display
```

The backend is a pipeline with a strict boundary and a pure core:

- **Strict decode** (ADR 5) — `encoding/json` with `DisallowUnknownFields`. A missing
  field, an unknown extra field, an unknown `kind`, an unknown operator, or a
  non-numeric operand never becomes a value: it is `MALFORMED_INPUT` → `400`.
- **Operation union** (ADR 2) — the decoded, well-formed `binary` operation. v1 ships
  only `binary`; the `kind` discriminant is the seam for `unary` and `expression`.
- **Fold evaluator** (ADR 2) over the **`Number`** type (ADR 3; `big.Rat` behind the
  boundary). A total function — the binary variant is the depth-1 case of the
  expression tree it will one day fold.
- **Typed result-or-error** (ADR 4) — an exact rational, or a coded failure.
  `DIVISION_BY_ZERO` is a domain outcome carried in the union at `200`; only the
  boundary failure is a `4xx`.

The result crosses as an exact rational (ADR 9); how many decimals to render is the
frontend's decision, and the endpoint never rounds. The same union would ride a later
WebSocket or `QUERY` transport unchanged (ADR 5) — the status is HTTP's, the union is
the contract's.
