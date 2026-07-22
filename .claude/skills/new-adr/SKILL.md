---
name: new-adr
description: Scaffold a new Architecture Decision Record under docs/adr/ with the next sequential number, using the project template and body convention (Status, Motivation, Decision, Consequences). Use when recording a new architectural decision.
---

# New ADR

Create a new Architecture Decision Record.

## Steps

1. Find the highest existing `NNNN-*.md` in `docs/adr/`; use the next number,
   zero-padded to four digits. Numbers are sequential with no gaps, and a number
   once assigned is never reused.
2. Copy the structure from `docs/adr/template.md`, and set the `# N. Title`
   heading to the new number and the decision's title.
3. Name the file `docs/adr/NNNN-kebab-case-title.md`.
4. Fill in the body: Status (start as `Draft`), Motivation, Decision, Consequences.
5. Add an entry under `## Index` in `docs/adr/README.md`, in number order:
   `- [N. Title](NNNN-kebab-title.md)`.

Keep it short and self-contained — one decision per record. A reversed decision is
superseded, never edited: keep the old record and set its Status to
`Superseded by ADR M`, and name what it replaces in the new record.
