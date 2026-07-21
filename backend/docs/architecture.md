# Backend Architecture

Two layers: an HTTP **boundary** that turns bytes into a validated request and a
typed outcome into a response, and a pure domain **core** that evaluates it. Raw
input becomes a `Number` only at the boundary; nothing above the core sees
`big.Rat`.

## Components

| Layer | Component | Responsibility |
| --- | --- | --- |
| Boundary | Handler (`net/http`) | Serve `POST /api/v1/calculations`; orchestrate decode → evaluate → encode. |
| Boundary | Strict decoder | `encoding/json` + `DisallowUnknownFields`; reject an unknown `kind`, a missing or extra field, an unknown operator, or a non-numeric operand as `MALFORMED_INPUT` (ADR 5). |
| Boundary | Status mapping | `MALFORMED_INPUT` → `400`; success and `DIVISION_BY_ZERO` → `200`, carried in the union (ADR 5). |
| Core | Operation union | The `{ kind: "binary", … }` value (ADR 2); `unary` and `expression` deferred behind the discriminant. |
| Core | `Number` | Smart-constructed exact rational; the `big.Rat` implementation stays hidden (ADR 3). |
| Core | Fold evaluator | A total function over the operation; the binary variant is the depth-1 case (ADR 2). |
| Core | Errors | Typed failures with stable codes — `DIVISION_BY_ZERO`, `MALFORMED_INPUT` (ADR 4). |

The **API boundary is the test seam**: tests drive the endpoint outside-in
(TDD, red-green-refactor), with unit tests on the pure core beneath. No test-only
hooks reach into production paths — the HTTP contract is the seam.

Stack and dependency rationale: [ADR 6](../../docs/adr/0006-backend-technology-stack.md).
The wire contract is [`docs/api-spec.yml`](../../docs/api-spec.yml).
