# Prompt History 003 — Design Docs from the ADRs

Date: 2026-07-21

The third session in the prompt backlog the spec asks us to keep. Where
[001](0001-adr-foundations.md) founded the ADR log bottom-up and
[002](0002-top-down-the-api-surface.md) fixed the API surface top-down, this one
turns the five accepted ADRs into the project's design docs — and records the four
decisions those docs forced into the open. The prompts below are the user's, in
order, each with a note on what it produced.

**Outcome:** The design docs — the architecture overview with a Mermaid diagram, the
OpenAPI 3.1 spec, and per-layer overview and architecture docs — and the decisions
behind them: the backend and frontend stacks (later folded into the
[backend](../../backend/docs/overview.md) and
[frontend](../../frontend/docs/overview.md) overviews; see
[005](0005-folding-the-stacks-into-the-story.md)),
[OpenAPI as the contract source](../adr/0007-openapi-as-the-contract-source.md) with a
generated TypeScript client, and
[result representation and display precision](../adr/0006-result-representation-and-display-precision.md).
The basic calculator ships `+ − × ÷` over exact rationals.

---

### 1. Produce the Design Docs from the ADRs
> Produce the project's design docs, derived strictly from and consistent with the
> accepted ADRs in docs/adr/ (0001–0005). Documentation only [...] prefer diagrams
> and tables over prose. [...] For any new ADR: follow docs/adr/template.md, use the
> next gapless number [...] Commit per file [...] architecture.md [...] api-spec.yml
> [...] Backend docs [...] Frontend docs [...] Resolve or explicitly flag these open
> items [...] the v1 binary operator set [...] whether integer pow is in [...] the
> result's on-the-wire form for a non-terminating rational [...] the display-precision
> decision itself. Where a decision is architecturally significant (tech stack,
> OpenAPI-driven client, display precision), write an ADR [...]

Read ADRs 1–5, the template, and the index; confirmed the contract they already
fix — a binary operation union, decimal-string operands parsed into a `Number` over
`big.Rat`, the two-code error set, one `POST /api/v1/calculations` with strict decode
and a layer-keyed status. Framed the work as six docs plus four new ADRs — the
backend and frontend stacks, OpenAPI-as-source, and result representation. Surfaced
the three open items for decision rather than guessing them.

### 2. Resolve the Open Items
> 1. Four ops only  2. Exact fraction string  3. option 1 but configurable per env
> var, default 2 decimals  4. option 1 but include tailwind

Settled the v1 operators at `+ − × ÷` — integer pow left out, since a non-integer
exponent would add a third failure mode and strain
[ADR 3](../adr/0003-numbers-as-exact-rationals.md) and
[ADR 4](../adr/0004-typed-failures-with-stable-error-codes.md); negate and percentage
wait for the `unary` variant. Fixed the result's wire form as the exact lowest-terms
rational (`1/3`, `5`, `-7/2`), lossless per
[ADR 5](../adr/0005-calculation-over-http.md), with inputs staying decimal strings —
the two grammars differ on purpose. Made display precision the frontend's:
`VITE_DISPLAY_DECIMALS` decimal places, default 2, truncated with a `…` marker and
the exact fraction on toggle. Approved the frontend stack — Vite, Vitest, React
Testing Library, `openapi-typescript`, `openapi-fetch` — plus Tailwind CSS. Wrote the
new ADRs, the architecture overview and OpenAPI spec, the per-layer docs, and this
record; committed each file with a single-line `docs:` message.
