# Prompt History 002 — Top-Down: The API Surface

Date: 2026-07-21

A companion thread to [001](0001-adr-foundations.md), taken the other way round.
Where 001 reasoned **bottom-up** — from how to represent a calculation up through
numbers and errors (ADRs 1–4) — this session reasoned **top-down**, from the outside
in: how the frontend and backend talk (transport), then the wire contract, then
where validation and errors belong. It produced ADR 5. Prompts are the user's, in
order, each with a one-line note on what it produced.

**Outcome:** ADR 5 (calculation over HTTP), reached top-down through the transport
and trust-boundary trade-offs — HTTP request/response vs. WebSocket, a string vs. a
structured wire, and where validation and error signalling belong.

---

### 1. Become an expert on the spec
> Make sure to become an expert on the product spec [...] help me out [...]
> designing the scope and also trade-offs between different alternatives.

Read the spec; surfaced the open forks (transport, number precision, single
operation vs. expression, error contract). Parallels 001's opening.

### 2. Transport: REST/HTTP vs. WebSocket
> a REST API must focus on resources [...] the new HTTP method called query [...]
> the calculator [...] interactive [...] would [HTTP] suffer from [...] TCP [...]
> two samples [...] REST endpoint [...] WebSocket endpoint.

Verified `QUERY` is RFC 10008 but not browser-ready; reframed per-character
validation as client-side; classified the requirement as stateless
request/response → HTTP, not WebSocket.

### 3. Is validation duplicated on both layers?
> if we are pushing this [validation] to the frontend for performance [...] aren't
> we also duplicating the same [validation] on the backend? Is that expected?

Yes, and expected: frontend validation is an advisory UX affordance, the backend
is the trust boundary. Keep the contract DRY, not the enforcement; compute only on
the backend.

### 4. Rich editing and the wire representation
> move the cursor around the expression or add parentheses [...] delete a character
> [...] keep the expression [...] as query params or [...] build a binary tree on a
> JSON payload [...] for the backend to validate?

Editing is entirely frontend. Send a string parsed authoritatively on the backend;
a client-built AST on the wire inverts the trust model (the client would author
precedence).

### 5. Minimal contract: a single binary operation
> encode as part of the AST the binary operation, a single one [...] we don't
> accept expressions longer than two operands [...] scales over stateful services.

Agreed the constraint; refined "it scales" — the internal AST/fold scales, the wire
stays decoupled. Parallels 001's ADR 2.

### 6. Wire format
> lets design with: wire is a string parsed authoritatively on the backend

Locked at the time; later reconciled against ADR 2's tagged-union struct (see 8).

### 7. Numbers and contract evolution
> 2. use big.Rat [...] a binary operation contract [...] scale to [...] unary [...]
> add the string expression [...] how the frontend is supposed to also evolve.

`big.Rat` (→ ADR 3, from 001). Described the frontend's evolution
(binary → unary → expression) and flagged a struct wire vs. a string wire in
tension.

### 8. Re-revisit on top of the latest ADRs
> re-revisit your conclusion on top of latest adrs

Re-read ADRs 2–4; the `kind`-discriminated tagged union dissolves the
string-vs-struct tension (additive variants, no migration). The API surface was the
last open item.

### 9. ADR 5: transport and error mapping
> yes lets continue with ADR 0005 [...] POST + JSON body [...] I lean towards
> [200 + result union for errors] [...] wdyt?

Chose `POST` + JSON body (with `QUERY` as a documented future swap). Settled error
transport on the hybrid — `400` for `MALFORMED_INPUT` (boundary), `200` + result
union for `DIVISION_BY_ZERO` (domain) — to keep the `4xx` rate a truthful signal.

### 10. Approve and record
> yes

Wrote ADR 5 (calculation over HTTP) and updated the index.

### 11. Commit, record, and hand off
> 1. commit following convention  2. save this session into prompts/  3. give me a
> prompt to follow up with final docs [...]

Committed ADR 5 and this record as per-file Conventional Commits; produced the
follow-up prompt for the final docs (architecture + Mermaid, OpenAPI → TS client,
per-layer docs, tech-stack ADRs).
