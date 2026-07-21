# Frontend

A React single-page app that enters an operand pair and an operator, validates them
advisorily, calls `POST /api/v1/calculations` (ADR 5), and renders the exact-rational
result. Client-side validation is UX; the backend is the authority.

## Stack at a glance

| Concern | Choice |
| --- | --- |
| Framework | React + TypeScript (`strict`) |
| Build / dev | Vite |
| Styling | Tailwind CSS |
| API client | Generated from the OpenAPI spec — `openapi-typescript` + `openapi-fetch` (ADR 8) |
| Tests | Vitest + React Testing Library; coverage via Vitest |
| Display precision | `VITE_DISPLAY_DECIMALS` decimal places, default 2 (ADR 9) |

Stack rationale in [ADR 7](../../docs/adr/0007-frontend-technology-stack.md); the
generated-client decision in
[ADR 8](../../docs/adr/0008-openapi-as-the-contract-source.md). See
[architecture.md](architecture.md) for the components.
