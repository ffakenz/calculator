# 8. Hexagonal Backend Architecture

## Status

Accepted

## Motivation

ADRs 2–5 already sort the backend into a pure core — an operation union, exact-rational
numbers, a typed result-or-error evaluated by a fold — and a thin HTTP edge that is
"the only place raw input becomes a `Number`" (ADR 5). What they leave unstated is how
those pieces depend on one another. Left implicit, the arithmetic core grows tendrils
into HTTP, and later into whatever stores history; the property the spec asks for
first — correctness — gets harder to test in isolation.

ADR 2 already anticipates the pressure: statefulness is "a thin effect shell folding
operations over a stored value, leaving the arithmetic core pure." That is a port
waiting to be named.

## Decision

- Organize the backend as **hexagonal — ports and adapters**. A pure **core** (domain
  and application) sits at the centre and depends on nothing outside itself; everything
  external reaches it only through a **port**, an interface the core owns. Dependencies
  point inward.
- Name the layers a request passes through, outside-in:
  - **Handling** — the *driving adapter*: the `net/http` boundary. Routing, reading the
    request, writing the response and its status. No domain logic.
  - **Mapping** — the adapter's translation, wire ↔ domain: strict-decode the DTO into
    the domain operation (parsing decimal strings into `Number`), encode the
    result-or-error, and map the outcome to a status (ADRs 3–5, 9). Parse, don't
    validate — this is where it happens.
  - **Service** — the *application core* behind an **inbound port**: the use case
    "evaluate a calculation." Pure orchestration — it invokes the evaluator and returns
    a typed result-or-error.
  - **Domain** — the pure kernel: the operation union, the `Number` type, the fold
    evaluator (ADRs 2–4). Knows nothing of HTTP or storage.
  - **Repository** — an **outbound port**, reserved. v1 is stateless, so the port has
    no adapter; it is the named seam for ADR 2's accumulator/history shell, and the core
    depends on the interface, never a concrete store.
- Ports are **small interfaces** — Go's grain (see the
  [backend overview](../../backend/docs/overview.md)) — so an adapter, real or a test
  double, is substitutable without touching the core.

## Consequences

- Each layer is composable and unit-testable in isolation: the domain and service need
  no HTTP; the handler runs against a fake service; a future repository adapter against
  the port's contract.
- The API boundary stays the primary test seam (ADR 5, outside-in TDD), now with the
  inner ports available for focused unit tests beneath it.
- A layer we do not yet need — the repository — costs only an interface, not an
  implementation; adding persistence later is a new driven adapter, not a reshaping.
- The core's purity (ADRs 2–4) becomes structural, not merely a convention: nothing
  inward can depend on HTTP or a store, because dependencies point one way.
- For a service this small the layers are thin, and that is fine — the value is the
  boundaries, not their bulk. Hexagonal is a backend decision; the frontend stays a
  component tree.
