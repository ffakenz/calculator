# Frontend

A React single-page app that behaves like a physical calculator: keys assemble
`a op b`, each completed operation is one call to `POST /api/v1/calculations`
(ADR 5), and the answer is carried into the next one (ADR 10). The exact-rational
result is rendered to a configurable number of decimal places. Client-side rules are
UX; the backend is the authority.

## Stack at a glance

| Concern | Choice |
| --- | --- |
| Framework | React + TypeScript (`strict`, plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`) |
| Build / dev | Vite |
| Styling | Tailwind CSS |
| API client | Generated from the OpenAPI spec — `openapi-typescript` + `openapi-fetch` (ADR 7) |
| Tests | Vitest + React Testing Library; properties over `fast-check` (ADR 11) |
| Coverage | Vitest v8 — `make frontend-cover` |
| Display precision | `VITE_DISPLAY_DECIMALS` decimal places, default 12 (ADR 6) |
| Endpoint | `VITE_API_BASE_URL`, default `http://localhost:8080/api/v1` |

**A small, modern toolchain.** React + TypeScript (`strict`) is the spec's mandate,
held to the letter — no non-null assertions, exhaustive unions with a `never` default
(`CLAUDE.md`). Vite builds and serves; Vitest with React Testing Library drives the
behavioural tests; Tailwind CSS styles utility-first and responsive, with no bespoke
design system for a single view. The API client is generated from the OpenAPI
contract, not hand-written (ADR 7).

**Two test-only dependencies, held out of what ships.** `fast-check` is the property
library the standard library does not provide (ADR 11); `jsdom` and Testing Library
give the components a DOM to be driven in. `make frontend-deps` greps the built bundle
for `fast-check` and fails the build if it appears — the frontend's counterpart to
`make backend-deps`.

**One pinned transitive dependency.** `openapi-typescript` still resolves
`@redocly/openapi-core` to a release that pulls a `js-yaml` with a published advisory
(GHSA-52cp-r559-cp3m). An `overrides` entry moves `js-yaml` to `^4.3.0`, which is
patched and which the tool still works against; overriding Redocly itself to its 2.x
line breaks its export map. `npm audit` is clean, and the tool is a code generator that
only ever reads this repository's own contract.

Approved dependencies: Vite, Vitest, React Testing Library, Tailwind CSS,
`openapi-typescript`, `openapi-fetch`, `fast-check`; anything further needs approval.

**The lockfile is generated on Linux.** npm records a platform variant's transitive
dependencies only where that variant is installed, so a lockfile written on macOS omits
what `@tailwindcss/oxide-wasm32-wasi` needs and `npm ci` then fails everywhere else —
CI and the image build included. `docker run --rm -v "$PWD":/w -w /w node:22-alpine npm
install --package-lock-only` regenerates it with every platform's entries; the result
still installs on macOS.

## In a container

`frontend/Dockerfile` builds the bundle on `node:22-alpine` and serves it from
`nginxinc/nginx-unprivileged` — non-root on port 8080, the standing the backend's
`scratch` image is held to. `frontend/nginx.conf` serves the assets, proxies the
contract's `/api` prefix to the service, and answers an unknown path with `404` rather
than an SPA fallback, because this app has one view and no client-side routes.

`VITE_API_BASE_URL` is baked at **build** time — Vite inlines `import.meta.env` — so the
image asks for the relative `/api/v1` and nginx decides where that goes. One image runs
behind any host without being rebuilt for it. The root `compose.yml` publishes only this
service; see the [README](../../README.md).

See [architecture.md](architecture.md) for the components.
