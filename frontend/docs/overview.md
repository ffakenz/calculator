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
| API client | Generated from the OpenAPI spec — `openapi-typescript` + `openapi-fetch` (ADR 7) |
| Tests | Vitest + React Testing Library; coverage via Vitest |
| Display precision | `VITE_DISPLAY_DECIMALS` decimal places, default 12 (ADR 6) |

**A small, modern toolchain.** React + TypeScript (`strict`) is the spec's mandate,
held to the letter — no non-null assertions, exhaustive unions with a `never` default
(`CLAUDE.md`). Vite builds and serves; Vitest with React Testing Library drives tests
outside-in from UI behaviour; Tailwind CSS styles utility-first and responsive, with no
bespoke design system for a single view. The API client is generated from the OpenAPI
contract, not hand-written (ADR 7). Approved dependencies: Vite, Vitest, React Testing
Library, Tailwind CSS, `openapi-typescript`, `openapi-fetch`; anything further needs
approval.

See [architecture.md](architecture.md) for the components.
