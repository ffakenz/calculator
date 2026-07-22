# Prompt History 007 — Aligning CLAUDE.md to the Calculator

Date: 2026-07-21

The repository's `CLAUDE.md` was carried over from a previous project (a Scala
orchestration API) and no longer described this one. This session realigned it to
the calculator — first to [the product spec](../product-spec.md), then to the
engineering discipline, the dependency policy, and the eight ADRs that had since
landed — and set up the repo's own `.claude/` tooling.

**Outcome:** `CLAUDE.md` was rewritten to match the spec and the ADRs — the
exact-rational domain, the single `POST /api/v1/calculations` operation, the
two-code error model, OpenAPI-first, and the hexagonal backend — with the
functional-programming principles made concrete for TypeScript and Go, a
minimal-dependency human-in-the-loop gate, and a no-test-only-code-in-`main` rule.
The [`new-adr`](../../.claude/skills/new-adr/SKILL.md) skill was ported and the
[`code-reviewer`](../../.claude/agents/code-reviewer.md) agent adapted to this
project's conventions; `.claude/` was un-ignored for this repo via a local
`.gitignore`, leaving the global policy untouched. Ten further ADRs were proposed
and left as a backlog, none drafted.

---

### 1. Align CLAUDE.md with the spec
> i have this CLAUDE.md from previous project. task: align it as per
> docs/product-spec.md requirements

The file described a Scala/Cats-Effect orchestration API; the spec asks for a
full-stack calculator (React + TypeScript, Go backend). Rewrote it for the
greenfield calculator, keeping only the portable conventions.

### 2. The engineering principles
> code everywhere as [...] Haskell [...] composition over inheritance [...]
> immutability and referential transparency [...] Curry-Howard [...] TDD [...]
> self-documented, no comments [...] avoid throwing exceptions [...] types as
> errors [...] never use null [...] total functions.

Rewrote the Engineering principles section around these, each translated into
concrete TypeScript and Go rules (and reinstated Curry-Howard, dropped earlier as
Scala-specific).

### 3. Fold TDD into testing; add the dependency gate
> Yes [fold the TDD pointer] [...] include directions about minimal dependency:
> never add a dependency to the package manager unless with user approval, with a
> human in the loop.

Made the Testing note point back to the TDD principle, and added a Dependencies
section with a human-in-the-loop gate over `npm install`/`go get`.

### 4. ADRs landed — refresh CLAUDE.md, mine the reference tooling, propose ADRs
> new ADR's have landed, anything [...] worth adding to CLAUDE.md? also look at
> [...] merchant-transactions-api-fwmcql/ [...] .claude/ skills, agents,
> workflows [...] also think of anyother ADR [...].

Digested the eight ADRs, `architecture.md`, and the OpenAPI spec; rewrote
CLAUDE.md around the decided architecture (exact rationals, single operation
endpoint, typed errors, OpenAPI-as-source, hexagonal layers). Inventoried the
reference repo's `.claude/` and proposed ten candidate ADRs, ranked.

### 5. Pick the tooling; hold the ADRs
> Tooling: Port new-adr skill, Adapt code-reviewer agent. New ADRs: none — leave
> as proposals.

Ported the `new-adr` skill (it already targeted this repo's template and index)
and adapted the `code-reviewer` agent for the hexagonal layers, the exact-rational
domain, the contract, and the functional discipline. Left the ADR backlog untouched.

### 6. No test-only code in main
> there must be no code under source main that exists just for the purpose of
> testing [...] it must be forbidden [...] focus the source main code to only
> reflect the reality needed to resolve the problem.

Promoted this to its own Engineering principle, carving out that test files and
test-only build files are not production code.

### 7. Un-ignore .claude/ locally
> the current project .claude/ must not be git ignored locally but the global
> policy must remain untouched. focus on simply un-ignoring .claude/ here.

The global gitignore excludes `.claude` everywhere. Added a repo-local `.gitignore`
with `!.claude/`; verified the assets are no longer ignored and the global file was
untouched.

### 8. Commit and record
> commit the .claude and the .gitignore and save the session inside prompts,
> following the convention.

Committed the local `.gitignore` and the `.claude/` tooling as Conventional
Commits (unsigned), and wrote this record. The CLAUDE.md realignment from this
session was left for a separate commit.
