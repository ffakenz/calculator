# Prompt History 006 — Raising the Precision Default

Date: 2026-07-21

A one-line correction to [003](0003-design-docs-from-the-adrs.md)'s display-precision
choice. Two decimal places, chosen there, proved too coarse for a calculator; the
default returns to the twelve first proposed.

**Outcome:** The display-precision default rose from 2 to 12 in
[ADR 6](../adr/0006-result-representation-and-display-precision.md) and the frontend
overview and architecture docs; the rule now renders *at most* that many decimal places
with trailing zeros trimmed, so integers stay clean at the wider budget. Still
`VITE_DISPLAY_DECIMALS`, still env-configurable.

---

### 1. Raise the Default
> make default precision the one used before, i was wrong 2 is to low

Set `VITE_DISPLAY_DECIMALS` back to 12 — the value first proposed before it was narrowed
to 2 — and refined the rule to at most N decimal places with trailing zeros trimmed, so
`5` shows as `5`, not `5.000000000000`, while a non-terminating value like `1/3` fills
the twelve places and marks the cut with `…`. Kept the decimal-places metric rather than
switching to significant figures.

### 2. Save the Session
> ok now save this session into prompts/ following the convention

Recorded the session as this entry, `0006`, mirroring the skeleton of
[001](0001-adr-foundations.md)–[005](0005-folding-the-stacks-into-the-story.md), and
committed it with a single-line `docs:` message.
