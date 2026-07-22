# 9. Schema Validation in the Contract Tests

## Status

Accepted

## Motivation

ADR 7 makes `docs/api-spec.yml` the single source of truth for the HTTP contract.
For the backend that is a claim requiring enforcement: the tests must fail when the
implementation and the document disagree, otherwise "source of truth" is an
aspiration.

There are two ways to enforce it. **Enumerate** the constraints — read the enums,
the patterns, the required key sets, and assert each one — or **validate**: hand a
real request and a real response to a library that understands OpenAPI and let it
check them against the schema.

Enumeration has a ceiling. It tests the parts of the schema someone thought to
write down, so a constraint the spec expresses but no test names is unenforced: a
response gaining a field, a `oneOf` branch drifting, a nested object losing a
bound. The ceiling binds hardest on the fuzz target, which can only assert the
invariants it was handed and so proves "never panics, roughly the right shape"
rather than "conforms."

Validation has no such ceiling, but it cannot be built from the standard library —
OpenAPI 3.1 schema evaluation is a large piece of machinery, and hand-rolling one
would be a far bigger liability than importing one. The backend's approved
dependency set (`backend/docs/overview.md`) admits only the standard library, so
this needs a decision rather than an import.

## Decision

- Adopt **`github.com/getkin/kin-openapi`** as a **test-only** dependency of the
  backend module. The standard-library-only rule continues to bind everything that
  ships: production code imports nothing outside the standard library, and this
  exception is reachable only from `_test.go` files.
- Enforce the contract by **validating real exchanges** against the document —
  `openapi3filter.ValidateResponse` over every response the suite produces,
  including every fuzz iteration. `doc.Validate` runs first, so a document that
  contradicts itself fails before any handler is exercised.
- Keep **properties** for the claims validation cannot express. Response validation
  proves conformance; it cannot prove the boundary *accepts exactly* the inputs the
  spec admits, nor that both error codes are reachable. Those remain
  `testing/quick` properties reading their oracle from the parsed document.
- **Import no router.** `openapi3filter` is normally driven by
  `routers/gorillamux`, which would pull a routing package into a service that
  deliberately has none. With one path and one method, the `routers.Route` is
  constructed directly from the parsed document.
- Require **v0.143.0 or later**: earlier releases reject this document, v0.128.0
  failing on OpenAPI 3.1's schema-level `examples` as *"extra sibling fields."*

## Consequences

- Every constraint in the document is enforced whether or not a test names it.
  Tightening the spec needs no corresponding test; the suite already checks it.
- Spec access is typed — `doc.Components.Schemas["Operator"].Value.Enum` — so a
  renamed schema is a compile or load failure rather than a lookup that silently
  finds nothing.
- **The module's Go floor rises to 1.25**, which kin-openapi requires. This is the
  sharpest cost: the `go` directive is module-wide, so building the *production*
  binary needs Go 1.25 even though nothing in it uses the dependency. A pinned
  `toolchain` directive makes the version explicit and downloads it automatically.
- Seven modules enter `go.sum` (kin-openapi, `go-openapi/jsonpointer`,
  `go-openapi/swag`, `oasdiff/yaml`, `oasdiff/yaml3`,
  `santhosh-tekuri/jsonschema`, `golang.org/x/text`). None is linked into the
  served binary: `go list -deps ./cmd/calculator` resolves to the standard library
  and this module alone.
- The suite depends on a third party's reading of OpenAPI. A kin-openapi bug could
  fail a correct handler or pass an incorrect one — the price of not hand-rolling a
  schema validator, and part of why the hand-written properties are kept rather
  than folded into validation.
- Validation costs throughput: the fuzz target runs roughly an order of magnitude
  fewer executions per second than a shape assertion would. Depth of checking is
  worth more here than iteration count.
- The standard-library claim narrows honestly: it is a claim about what ships, not
  about the repository.
