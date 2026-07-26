# Backend Architecture

Hexagonal — ports and adapters (ADR 8). A pure **core** (domain and application) sits
at the centre and depends on nothing outside itself; adapters reach it only through
ports, and dependencies point inward. Raw input becomes a `Number` only at the edge
(ADR 5); nothing inward sees `big.Rat` or HTTP.

## Layers

### Handling — driving adapter
The `net/http` boundary: serve `POST /api/v1/calculations`, read the body, write the
response and its status, answer the cross-origin preflight, and refuse a method or a
path it does not serve — with a status and no body, so nothing it writes is unreadable
as the union. No domain logic — it calls the service's inbound port and renders
whatever comes back.
- *Invariant:* the only component that performs HTTP — that reads a request or writes a
  response. Naming a status is not performing one: Mapping decides *which* status an
  outcome earns (below), and Handling is the only layer that writes it.

### Mapping — wire ↔ domain
Translate at the boundary: strict-decode the request into the domain operation,
parsing each operand string into a `Number`; encode the result-or-error into
the response DTO; map the outcome to a status — `MALFORMED_INPUT` → `400`, success and
the domain's failures → `200` (ADRs 3–6). Decoding uses `encoding/json/v2`, which
matches field names case-sensitively and rejects unknown members; the standard
`encoding/json` would accept `LEFT` as `left`, making the answer depend on JSON key
order. The package choice and its build flag are in the
[overview](overview.md).
The media type is checked here for the same reason the fields are: a body the request
did not declare as JSON is one this layer will not guess at. A body too large to read
is separated from a body that was read and found wanting — both are `MALFORMED_INPUT`,
but only the second is a claim about what the body said.
- *Invariants:* parse, don't validate — an unknown `kind`/field/operator, a duplicate
  member, an undeclared media type, or a non-numeric operand never becomes a value, it
  becomes `MALFORMED_INPUT`; the grammars meet here — a decimal or an exact rational in,
  an exact rational out, so what this layer emits it also accepts (ADR 10); and the status
  a code earns is decided by an exhaustive case over the codes, so a code added later
  cannot inherit `200` by falling through.

### Service — application core (inbound port)
The use case "evaluate a calculation": take a validated operation, return a typed
result-or-error by invoking the evaluator. Pure orchestration — no I/O, no HTTP.
- *Invariant:* the inbound port is a small interface; the handling adapter depends on
  it, not the reverse (ADR 8).

### Domain — the pure kernel
- **Operation union** — `{ kind: "binary", … }` (ADR 2), an enum-tagged discriminated
  union; `unary` and `expression` are the deferred variants behind the discriminant.
- **`Number`** — a smart-constructed exact rational whose existence proves its
  validity; the `big.Rat` implementation stays hidden (ADR 3).
- **Fold (default) evaluator** — a total function over the operation; the binary variant
  is the depth-1 case of the expression tree it will one day fold. It guards `÷0`,
  returning `DIVISION_BY_ZERO` rather than failing (ADRs 2, 4).
- **`power`** — a fifth binary operator, exact or not at all (ADR 14). `x^(p/q)` takes
  the `q`-th root first and answers only when the numerator and denominator are both
  perfect `q`-th powers, so `9^(1/2)` is `3` while `2^(1/2)` is a typed failure rather
  than an approximation. `big.Rat` has no `Sqrt` and `big.Int` no `Root`, so the whole
  root is Newton's method over `big.Int`, proven by the property that a returned root
  raised back reproduces its input. A size guard bounds the answer before anything is
  multiplied — eleven bytes of exponent would otherwise ask for a numerator no memory
  answers.
- **Errors** — typed failures with stable codes: `DIVISION_BY_ZERO`,
  `UNREPRESENTABLE_RESULT` and `MALFORMED_INPUT` (ADRs 4, 14).
- *Invariants:* total and pure — same input, same output, no effects; no NaN, infinity,
  or overflow can arise over the rationals (ADR 3). A value that escapes them is refused,
  never approximated.

### Repository — outbound port (reserved)
No adapter *and no code* in v1: the basic calculator is stateless, so nothing is
stored and nothing would reference the interface. This record is the seam — named for
ADR 2's effect shell, an accumulator or history that folds operations over a stored
value — and it becomes a Go interface in the commit that first needs one, with the
core depending on it and never on a concrete store (ADR 8).

## Testing

The **API boundary is the primary test seam**: tests drive the endpoint outside-in
(TDD, red-green-refactor). Beneath it, each port makes a layer unit-testable in
isolation — the domain and service without HTTP, the handler against a fake service, a
future repository adapter against the port's contract. No test-only hooks reach
production paths; the ports are the seams.

A test earns its place by proving something, in two kinds. **Properties**
(`testing/quick`, plus fuzz targets) state the pure core's laws over generated
values: the field laws, the exponent laws in both directions, the operand grammar,
canonical lowest-terms rendering, and that evaluation is total and referentially
transparent with the domain's two codes as its only failures. **Contract tests** hold the boundary to
[`docs/api-spec.yml`](../../docs/api-spec.yml), loaded at test runtime: every
response is validated against the whole schema (ADR 9), and beside that sit the
claims validation cannot express — that the boundary accepts exactly the inputs the
spec admits, that every error code is reachable, and the documented examples
replayed through the real handler. Between them, the arithmetic is proved by law and
the wire by contract; nothing is asserted twice.

Stack and dependency rationale: [backend overview](overview.md); the layering:
[ADR 8](../../docs/adr/0008-hexagonal-architecture.md). The wire contract is
[`docs/api-spec.yml`](../../docs/api-spec.yml).
