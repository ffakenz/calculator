# Prompt History 004 — Hexagonal Layers and the Kind Enum

Date: 2026-07-21

A change pass over [003](0003-design-docs-from-the-adrs.md). The docs were close, but
the architecture read at a single altitude and the operation `kind` was a bare
constant rather than a discriminant over a set. This session splits the architecture —
the top-level names the whole-application layers, each layer's detail moves into its
component doc — models `kind` as an enum, and records the backend's hexagonal shape.
The prompts below are the user's, in order, each with a note on what it produced.

**Outcome:** A new [ADR 10](../adr/0010-hexagonal-architecture.md) fixing a hexagonal
backend — handling and mapping adapters, a service inbound port, the pure domain, and a
reserved repository outbound port. The OpenAPI `kind` became an `enum`; the top-level
architecture gained the application layers and a key-decisions map; the backend
architecture doc took on the per-layer invariants. Error codes stay string-only — no
numeric sequence.

---

### 1. Layers, the Kind Enum, and Error Codes
> error codes right now are an enum. Not sure if it's worth starting an error code
> sequence number. [...] we are not discriminating the different kinds. Right now kind
> is a string in OpenAPI. It has to be an enum [...] I expected the layers to also be
> there, like: the service layer [...] the repository layer [...] the handling layer
> [...] the mapping layer [...] The high overview must be a way to discuss about the
> whole application architecture while each separate component must go into further
> details and there we will probably hold the different invariants and decisions.

Read the request as three moves: model `kind` as an enum, not a bare `const`; lift the
layers into the top-level overview; push each layer's detail down into its component
doc. Confirmed the altitude split — breadth up top, invariants in the per-layer docs.
Surfaced two forks: an error-code numbering scheme, and whether the layering earns an
ADR.

### 2. String Codes, and a Hexagonal ADR
> 1. Keep string codes only  2. favor or create an ADR about hexagonal architecture and
> the different layers, despite [...] we don't have persistence yet. We want [...] clear
> boundaries between them, which produces [...] every layer composable and
> unit-testable independently

Kept the two error codes as strings — the code is already the contract
([ADR 4](../adr/0004-typed-failures-with-stable-error-codes.md)), and two
self-describing names need no numbers. Framed the layering as full hexagonal — ports
and adapters — with the repository as an outbound port reserved for the state
[ADR 2](../adr/0002-single-operation-as-the-calculation-unit.md) anticipates, unbuilt
in v1. Wrote [ADR 10](../adr/0010-hexagonal-architecture.md), reworked the top-level
architecture around the layers with a key-decisions map, detailed them in the backend
doc, switched the spec's `kind` to an enum, and recorded this session.
