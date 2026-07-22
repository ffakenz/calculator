# Prompt History 005 — Folding the Stacks into the Story

Date: 2026-07-21

A second change pass, tidying the ADR log before review. Two instincts drove it: the
backend and frontend technology records read more like documentation than architectural
decisions — the languages are already fixed in `CLAUDE.md` — and result representation
sat oddly beside the hexagonal ADR when it belongs near the number semantics it refines.
The prompts below are the user's, in order, each with a note on what it produced.

**Outcome:** The two tech-stack ADRs folded into the
[backend](../../backend/docs/overview.md) and
[frontend](../../frontend/docs/overview.md) overviews; the survivors renumbered gapless
into a bottom-up story — 6
[result representation](../adr/0006-result-representation-and-display-precision.md), 7
[OpenAPI as the contract source](../adr/0007-openapi-as-the-contract-source.md), 8
[hexagonal architecture](../adr/0008-hexagonal-architecture.md). A one-time pre-review
exception to [ADR 1](../adr/0001-record-architecture-decisions.md)'s "numbers are never
reused"; every cross-reference retargeted, and the docs are ready for review.

---

### 1. Move the Stacks; Order the Story
> maybe it's worth moving the ADRs for backend and front-end technologies [...] should
> they be simply folded into their own documentation stack because I believe that
> [CLAUDE.md] already mentions that? I just want to keep the architectural decision
> records for highlighting the most important aspects [...] I want to move this ADR to
> the very end, renumber them [...] question whether they should be captured as ADRs or
> as part of existing documentation. [...] the result representation and display
> precision [...] should live probably not next to the hexagonal architecture [...]
> reorder the ADRs bottom-up so they kind of tell a story

Read two moves under one goal — a legible, story-ordered log. Agreed the tech stacks are
documentation, not decisions, and that precision belongs by the number semantics, held
back only by its wire-form dependence on
[ADR 5](../adr/0005-calculation-over-http.md). Flagged the tension with
[ADR 1](../adr/0001-record-architecture-decisions.md) — numbers are never reused — and
framed the renumber as a one-time pre-review cleanup.

### 2. Fold and Renumber
> Fold stacks + story order

Folded the backend and frontend stacks into their overviews, carrying the rationale and
the dependency approvals. Renumbered the survivors to 6, 7, 8 — result representation
right after HTTP, then OpenAPI, then hexagonal — and retargeted every reference across
the architecture docs, the OpenAPI spec, the index, and the earlier prompt histories.
Eight ADRs, each a genuine architectural aspect; ready for review.
