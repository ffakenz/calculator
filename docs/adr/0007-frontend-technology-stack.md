# 7. Frontend Technology Stack

## Status

Accepted

## Motivation

The frontend enters an operand pair and an operator, validates them advisorily,
calls the endpoint (ADR 5), and renders an exact-rational result (ADR 9). The spec
fixes React + TypeScript; what is left is the build tool, the test tools, styling,
and how the API client is produced. The minimal-footprint principle keeps the set
small and the choices boring.

## Decision

- **React + TypeScript**, `strict` on — the spec's mandate, held to the letter: no
  non-null assertions, exhaustive unions with a `never` default (`CLAUDE.md`).
- **Vite** for the dev server and production build — minimal config, first-class
  TypeScript, fast feedback.
- **Vitest + React Testing Library** for tests, driven outside-in from UI behaviour
  (`CLAUDE.md`); coverage is a Vitest run (the spec's coverage deliverable).
- **Tailwind CSS** for styling — utility-first and responsive, no bespoke design
  system to maintain for a single-view app.
- The API client is **generated from the OpenAPI spec, not hand-written** (ADR 8):
  `openapi-typescript` for types, `openapi-fetch` for the typed call.
- Approved dependencies: Vite, Vitest, React Testing Library, Tailwind CSS,
  `openapi-typescript`, `openapi-fetch`. Anything further needs approval.

## Consequences

- A small, modern, replaceable toolchain; each piece does one thing.
- Strict TypeScript over generated contract types makes the API's illegal states
  unrepresentable in the client, not merely discouraged.
- Tailwind keeps styling in the markup — no CSS architecture to grow for one view;
  responsiveness (a spec requirement) is utility classes, not custom breakpoints.
- Vite and Vitest share one config and one mental model, keeping build and test
  close.
