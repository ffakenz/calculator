# Prompt History 001 — ADR Foundations

Date: 2026-07-21

The spec asks for a prompt-history backlog so the build history stays
reproducible. This records, in order, the user prompts that drove the session,
each with a one-line note on what it produced.

**Outcome:** founded the ADR log — ADRs 1–4 (the ADR practice, the calculation
unit, number semantics, and the error taxonomy) — and identified the
basic-vs-scientific calculator split as the design's guiding axis.

---

### 1. Become an expert on the spec
> Make sure to become an expert on the product spec [...] help me out on designing
> the scope and also trade-offs between different alternatives.

Read `docs/product-spec.md`; mapped the scope and the open forks (API shape,
number precision, statefulness, expression vs. single operation).

### 2. Reason bottom-up; represent a calculation; start ADRs
> [...] reasoning about the project bottom up [...] how to represent a calculation
> expression [...] a binary tree structure [...] give me alternatives and
> trade-offs and recommend [...] start drafting ADRs [...] look at
> `../../repos/nube/merchant-transactions-api-fwmcql/docs` for reference.

Studied the reference ADR format. Framed the real fork: sequence (left-to-right
tape) vs. binary tree (precedence).

### 3. Clarify the recommendation
> So you suggest [...] a monotonically increasing sequence of binary operations.
> Is that right?

Distinguished the two semantics — a left fold and a tree give different results
for `2 + 3 × 4` — so the choice is product semantics, not representation taste.

### 4. Scope the unit: a single binary operation, defer the evaluator
> [...] a full expression evaluator [...] we want [...] in the future. [...] just
> encode as part of the AST the binary operation, a single one [...] the API
> between frontend and backend [...] scales over stateful services.

Agreed the single binary operation as the unit; refined the boundary (accept the
atom exactly) and the evaluator (fold-shaped), with recursion deferred.

### 5. Approve
> accepted

Wrote ADR 1 (record architecture decisions) and ADR 2 (the calculation unit).

### 6. Review: operation union, basic vs. scientific, numbers, errors
> [...] a schema for binary / unary / full operation [...] the naive/trivial vs
> the scientific calculator [...] for number semantics [...] big.Rat [...]
> NaN/Infinity/overflow [...] specific types + error-codes.

Surfaced the basic-vs-scientific axis running through the contract, the number
domain, and the error set. Recommended a tagged-union contract (ship `binary`;
name `unary`/`expression` as additive), `big.Rat` behind a `Number` type with
decimal strings on the wire, and a two-code error taxonomy.

### 7. Confirm the scope
> 1. a   2. confirm   3. yes

v1 ships the `binary` variant only; √ is deferred to the scientific mode. Revised
ADR 2 → "Single Operation as the Calculation Unit"; added ADR 3 (numbers as exact
rationals) and ADR 4 (typed failures with stable error codes); updated the index.

### 8. Commit and record
> yes commit each uncommitted file incrementally following convention. then save
> this session into prompts/

Committed the docs and the ADR log as per-file Conventional Commits (unsigned —
the signing key had expired), and wrote this record.
