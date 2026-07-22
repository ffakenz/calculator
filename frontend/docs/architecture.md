# Frontend Architecture

A one-view app around a single call. State is minimal and local; the API client and
its types are generated from the contract (ADR 7), so the editor and the display work
against the same shapes the backend enforces.

## Components

| Component | Responsibility |
| --- | --- |
| Input / editor | Enter `left`, `right`, and the operator; hold them as the draft calculation. |
| Advisory validation | Mirror the contract client-side — well-formed decimal operands, a known operator — for instant feedback. Non-authoritative; the backend re-checks (ADR 5). |
| Generated API client | `openapi-typescript` types with an `openapi-fetch` call; the only thing that talks to the backend (ADR 7). |
| Result display | Render the exact rational to `VITE_DISPLAY_DECIMALS` places (default 12, trailing zeros trimmed) with a `…` marker when it continues, and the exact fraction on toggle (ADR 6). |
| State | Local UI state — the draft calculation, the last response, request-in-flight. No shared store for one view. |

Advisory validation and the backend's strict decode read **one source** — the
OpenAPI contract — so the check is the same contract read twice, not duplicated logic
(ADR 7). Tests drive UI behaviour outside-in (Vitest + React Testing Library), with
unit tests on the rational-to-decimal rendering.

Stack rationale: [frontend overview](overview.md). The wire contract is
[`docs/api-spec.yml`](../../docs/api-spec.yml).
