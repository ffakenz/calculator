# Backend Architecture

Hexagonal — ports and adapters (ADR 10). A pure **core** (domain and application) sits
at the centre and depends on nothing outside itself; adapters reach it only through
ports, and dependencies point inward. Raw input becomes a `Number` only at the edge
(ADR 5); nothing inward sees `big.Rat` or HTTP.

## Layers

### Handling — driving adapter
The `net/http` boundary: serve `POST /api/v1/calculations`, read the body, write the
response and its status. No domain logic — it calls the service's inbound port and
renders whatever comes back.
- *Invariant:* the only component that speaks HTTP.

### Mapping — wire ↔ domain
Translate at the boundary: strict-decode the request DTO (`encoding/json` +
`DisallowUnknownFields`) into the domain operation, parsing each decimal-string operand
into a `Number`; encode the result-or-error into the response DTO; map the outcome to a
status — `MALFORMED_INPUT` → `400`, success and `DIVISION_BY_ZERO` → `200` (ADRs 3–5, 9).
- *Invariants:* parse, don't validate — an unknown `kind`/field/operator or a
  non-numeric operand never becomes a value, it becomes `MALFORMED_INPUT`; the two
  grammars meet here — decimal strings in, an exact rational string out.

### Service — application core (inbound port)
The use case "evaluate a calculation": take a validated operation, return a typed
result-or-error by invoking the evaluator. Pure orchestration — no I/O, no HTTP.
- *Invariant:* the inbound port is a small interface; the handling adapter depends on
  it, not the reverse (ADRs 6, 10).

### Domain — the pure kernel
- **Operation union** — `{ kind: "binary", … }` (ADR 2), an enum-tagged discriminated
  union; `unary` and `expression` are the deferred variants behind the discriminant.
- **`Number`** — a smart-constructed exact rational whose existence proves its
  validity; the `big.Rat` implementation stays hidden (ADR 3).
- **Fold (default) evaluator** — a total function over the operation; the binary variant
  is the depth-1 case of the expression tree it will one day fold. It guards `÷0`,
  returning `DIVISION_BY_ZERO` rather than failing (ADRs 2, 4).
- **Errors** — typed failures with stable codes, `DIVISION_BY_ZERO` and
  `MALFORMED_INPUT` (ADR 4).
- *Invariants:* total and pure — same input, same output, no effects; no NaN, infinity,
  or overflow can arise over the rationals (ADR 3).

### Repository — outbound port (reserved)
No adapter in v1: the basic calculator is stateless, so nothing is stored. The port is
the named seam for ADR 2's effect shell — an accumulator or history that folds
operations over a stored value — and the core will depend on the interface, never a
concrete store (ADR 10).

## Testing

The **API boundary is the primary test seam**: tests drive the endpoint outside-in
(TDD, red-green-refactor). Beneath it, each port makes a layer unit-testable in
isolation — the domain and service without HTTP, the handler against a fake service, a
future repository adapter against the port's contract. No test-only hooks reach
production paths; the ports are the seams.

Stack and dependency rationale: [ADR 6](../../docs/adr/0006-backend-technology-stack.md);
the layering: [ADR 10](../../docs/adr/0010-hexagonal-architecture.md). The wire contract
is [`docs/api-spec.yml`](../../docs/api-spec.yml).
